import { isProduction } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { countRecords, createRecord, findOneRecord, findRecordById, findRecords, deleteRecord, updateRecord } from "../utils/repository.js";
import { createApplication } from "./application.service.js";
import { canonicalJobKey, listJobSourceReadiness, mergeJobRecords, normalizeJobSourceJob, parseCsvPreview } from "./job-source.service.js";
import { technicalKeywordBank } from "./ats-scoring.service.js";
import { aiService } from "../ai/ai.service.js";
import { createNotification } from "./notification.service.js";

import mongoose from "mongoose";
import { isDbReady } from "../config/db.js";
import { updateApplicationStatus } from "./application.service.js";

async function saveSyncStatusToDb(lastSyncedAt: Date, newJobsCount: number, status: "success" | "failed" | "partial") {
  if (isDbReady() && mongoose.connection.db) {
    try {
      const col = mongoose.connection.db.collection("sys_sync_status");
      await col.updateOne(
        { key: "jobs" },
        { $set: { lastSyncedAt, newJobsCount, status, updatedAt: new Date() } },
        { upsert: true }
      );
    } catch (e) {
      console.error("Failed to save sync status to MongoDB:", e);
    }
  }
}

async function loadSyncStatusFromDb() {
  if (isDbReady() && mongoose.connection.db) {
    try {
      const col = mongoose.connection.db.collection("sys_sync_status");
      const doc = await col.findOne({ key: "jobs" });
      if (doc) {
        return {
          lastSyncedAt: doc.lastSyncedAt ? new Date(doc.lastSyncedAt) : null,
          newJobsCount: doc.newJobsCount || 0,
          status: doc.status || "success"
        };
      }
    } catch (e) {
      console.error("Failed to load sync status from MongoDB:", e);
    }
  }
  return null;
}

let lastSyncTime: Date | null = null;
let lastNewJobsCount = 0;
let lastSyncStatus = "success";

async function getOrLoadSyncStatus() {
  if (lastSyncTime === null) {
    const dbStatus = await loadSyncStatusFromDb();
    if (dbStatus) {
      lastSyncTime = dbStatus.lastSyncedAt;
      lastNewJobsCount = dbStatus.newJobsCount;
      lastSyncStatus = dbStatus.status;
    }
  }
  return { lastSyncTime, lastNewJobsCount, lastSyncStatus };
}

export const sampleJobs = [
  ["React Developer", "PixelCraft Labs", "Bengaluru", "Hybrid", "Full-time", "0-2 years", ["React", "TypeScript", "Tailwind", "REST API"]],
  ["MERN Stack Developer", "StackNova", "Remote", "Remote", "Full-time", "0-1 years", ["React", "Node.js", "Express", "MongoDB"]],
  ["Node.js Developer", "ApiForge", "Pune", "Onsite", "Full-time", "1-2 years", ["Node.js", "Express", "MongoDB", "JWT"]],
  ["Full Stack Developer", "CareerOS", "Hyderabad", "Hybrid", "Full-time", "0-2 years", ["React", "Node.js", "MongoDB", "TypeScript"]],
  ["Java Developer", "CoreBridge", "Chennai", "Onsite", "Full-time", "0-2 years", ["Java", "DSA", "SQL", "Spring Boot"]],
  ["Frontend Developer Intern", "DesignLoop", "Remote", "Remote", "Internship", "Fresher", ["React", "JavaScript", "CSS", "HTML"]],
  ["Backend Developer Intern", "ServerSide Co", "Mumbai", "Hybrid", "Internship", "Fresher", ["Node.js", "Express", "MongoDB", "REST API"]],
  ["Remote Full Stack Intern", "LaunchPad AI", "Remote", "Remote", "Internship", "Fresher", ["React", "Node.js", "Git", "APIs"]],
  ["Junior Software Engineer", "DevHarbor", "Noida", "Hybrid", "Full-time", "0-1 years", ["JavaScript", "DSA", "React", "SQL"]]
];

/**
 * Seeds fictional demo listings into an empty database. These companies and
 * apply links are not real, so this never runs in production unless
 * SEED_SAMPLE_JOBS=true is set explicitly (e.g. for a demo deployment).
 */
export async function ensureSampleJobs() {
  if (isProduction && process.env.SEED_SAMPLE_JOBS !== "true") return;
  if ((await countRecords("jobs")) > 0) return;
  const now = Date.now();
  for (const [index, item] of sampleJobs.entries()) {
    const [title, company, location, remoteType, jobType, experienceRequired, skillsRequired] = item as any;
    await createRecord("jobs", normalizeJobSourceJob({
      title,
      company,
      location,
      remoteType,
      jobType,
      experienceRequired,
      salaryMin: 300000 + index * 50000,
      salaryMax: 700000 + index * 75000,
      currency: "INR",
      description: "Sample listing for demo purposes - not a real vacancy. " + title + " role for job seekers with practical projects and strong fundamentals.",
      responsibilities: ["Build user-facing features", "Work with APIs", "Document decisions", "Collaborate with product and engineering"],
      requirements: ["Portfolio projects", "Good communication", "Core programming fundamentals"],
      skillsRequired,
      applyUrl: "https://example.com/apply/" + index,
      source: "Sample data (demo)",
      trustScore: 82 - index,
      scamRiskScore: 8 + index,
      postedAt: new Date(now - index * 86400000),
      expiresAt: new Date(now + (20 + index) * 86400000)
    }));
  }
}

const JOB_REFERENCE_COLLECTIONS = ["applications", "applicationKits", "jobMatches", "jobScamReports", "mockInterviews", "tailoredResumes"] as const;

function jobCompleteness(job: any) {
  return (
    Math.min(String(job.description || "").length, 4000) / 100 +
    (job.salaryMin ? 5 : 0) +
    (job.skillsRequired?.length || 0) +
    (job.experienceRequired && job.experienceRequired !== "Not specified" ? 3 : 0) +
    (job.applyUrl ? 2 : 0)
  );
}

/** Groups jobs that are the same vacancy (same canonical key). Pure, so it can be tested without a database. */
export function findDuplicateJobGroups(jobs: any[]) {
  const groups = new Map<string, any[]>();
  for (const job of jobs) {
    const key = job.canonicalKey || canonicalJobKey(job.title, job.company, job.location);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) || []), job]);
  }
  return Array.from(groups.entries()).filter(([, items]) => items.length > 1).map(([key, items]) => ({ key, items }));
}

/** Duplicate groups merged per cleanup run on a real database (the rest wait for the next 6-hourly run). */
const DEDUPE_GROUPS_PER_RUN = 1000;
const DEDUPE_BATCH_SIZE = 500;

/**
 * Merges one group of duplicate vacancies instead of deleting blindly: user records (applications, kits,
 * matches...) are re-pointed to the kept job, the other listing's apply link is kept in alternateSources,
 * and only then is the duplicate removed.
 */
async function mergeDuplicateGroup(key: string, items: any[]) {
  let removed = 0;
  let repointed = 0;
  const referenceCounts = new Map<string, number>();
  for (const job of items) {
    let total = 0;
    for (const collection of JOB_REFERENCE_COLLECTIONS) total += (await findRecords(collection, { jobId: String(job._id) })).length;
    referenceCounts.set(String(job._id), total);
  }
  // Keep the job users already interact with, then the most complete one, then the newest.
  const ordered = [...items].sort((a, b) =>
    (referenceCounts.get(String(b._id)) || 0) - (referenceCounts.get(String(a._id)) || 0) ||
    jobCompleteness(b) - jobCompleteness(a) ||
    new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
  let primary = ordered[0];
  for (const duplicate of ordered.slice(1)) {
    primary = { ...primary, ...mergeJobRecords(primary, duplicate, { preferIncoming: false }), _id: primary._id, createdAt: primary.createdAt };
    // Order matters: save the merged primary and move user records first, delete the duplicate last.
    const { _id: primaryId, createdAt: _createdAt, __v: _version, ...fields } = primary as any;
    await updateRecord("jobs", String(primaryId), { ...fields, canonicalKey: key });
    for (const collection of JOB_REFERENCE_COLLECTIONS) {
      const refs = await findRecords(collection, { jobId: String(duplicate._id) });
      for (const ref of refs) {
        await updateRecord(collection, String(ref._id), { jobId: primary._id });
        repointed += 1;
      }
    }
    await deleteRecord("jobs", String(duplicate._id));
    removed += 1;
  }
  return { removed, repointed };
}

/** Backfills canonicalKey on jobs created before it existed, streaming in batches (never holds all jobs). */
async function backfillCanonicalKeysInDb(): Promise<number> {
  const col = mongoose.connection.db!.collection("jobs");
  const cursor = col.find(
    { $or: [{ canonicalKey: { $exists: false } }, { canonicalKey: null }, { canonicalKey: "" }] },
    { projection: { title: 1, company: 1, location: 1 } }
  );
  let batch: any[] = [];
  let backfilled = 0;
  const flush = async () => {
    if (batch.length === 0) return;
    await col.bulkWrite(batch, { ordered: false });
    backfilled += batch.length;
    batch = [];
  };
  for await (const doc of cursor) {
    const key = canonicalJobKey(doc.title, doc.company, doc.location);
    if (!key) continue;
    batch.push({ updateOne: { filter: { _id: doc._id }, update: { $set: { canonicalKey: key } } } });
    if (batch.length >= DEDUPE_BATCH_SIZE) await flush();
  }
  await flush();
  return backfilled;
}

/**
 * Merges duplicate vacancies (see mergeDuplicateGroup) and backfills canonicalKey on older jobs.
 * On a real database the duplicate keys are found with a MongoDB aggregation and each group is loaded
 * on its own, so memory stays small however many jobs exist. The in-memory store (dev/tests) is small
 * and uses the plain in-process pass.
 */
export async function cleanupDuplicates() {
  if (isDbReady() && mongoose.connection.db) {
    const col = mongoose.connection.db.collection("jobs");
    await col.createIndex({ canonicalKey: 1 }); // same index the Job model declares; makes the per-group lookups cheap
    const backfilled = await backfillCanonicalKeysInDb();
    const groups = await col.aggregate(
      [
        { $match: { canonicalKey: { $type: "string", $ne: "" } } },
        { $group: { _id: "$canonicalKey", count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: DEDUPE_GROUPS_PER_RUN + 1 }
      ],
      { allowDiskUse: true }
    ).toArray();
    const more = groups.length > DEDUPE_GROUPS_PER_RUN;
    let removed = 0;
    let repointed = 0;
    for (const group of groups.slice(0, DEDUPE_GROUPS_PER_RUN)) {
      const result = await mergeDuplicateGroup(String(group._id), await findRecords("jobs", { canonicalKey: String(group._id) }));
      removed += result.removed;
      repointed += result.repointed;
    }
    if (removed > 0 || backfilled > 0 || more) {
      console.info(`Job dedupe: merged ${removed} duplicate jobs, re-pointed ${repointed} user records, backfilled ${backfilled} keys${more ? ` (more duplicate groups remain; they are handled on the next run)` : ""}.`);
    }
    return more ? { removed, repointed, backfilled, more } : { removed, repointed, backfilled };
  }

  const jobs = await findRecords("jobs", {}, { sort: { createdAt: -1 } });
  let backfilled = 0;
  for (const job of jobs) {
    if (!job.canonicalKey) {
      const key = canonicalJobKey(job.title, job.company, job.location);
      if (key) {
        job.canonicalKey = key;
        await updateRecord("jobs", String(job._id), { canonicalKey: key });
        backfilled += 1;
      }
    }
  }

  let removed = 0;
  let repointed = 0;
  for (const { key, items } of findDuplicateJobGroups(jobs)) {
    const result = await mergeDuplicateGroup(key, items);
    removed += result.removed;
    repointed += result.repointed;
  }

  if (removed > 0 || backfilled > 0) {
    console.info(`Job dedupe: merged ${removed} duplicate jobs, re-pointed ${repointed} user records, backfilled ${backfilled} keys.`);
  }
  return { removed, repointed, backfilled };
}

async function notifyUsersOfNewJobs(newJobsCount: number) {
  if (newJobsCount <= 0) return;
  const profiles = await findRecords("profiles");
  for (const profile of profiles) {
    const userId = String(profile.userId);
    await createNotification(userId, {
      type: "job_match",
      title: "New Matching Jobs Found",
      message: `We found ${newJobsCount} new jobs from our latest feed refresh. Check them out!`,
      actionUrl: "/jobs",
      dedupeKey: `new-jobs-sync:${new Date().toISOString().slice(0, 10)}`
    });
  }
}

export async function refreshJobs(userId: string) {
  const COOLDOWN_MS = 60 * 1000; // 60 seconds
  const now = new Date();
  
  const { lastSyncTime: syncTime, lastNewJobsCount: newJobs, lastSyncStatus: syncStatus } = await getOrLoadSyncStatus();
  
  if (process.env.NODE_ENV !== "test" && syncTime && (now.getTime() - syncTime.getTime() < COOLDOWN_MS)) {
    const cooldownRemainingMs = COOLDOWN_MS - (now.getTime() - syncTime.getTime());
    return {
      success: true,
      message: "Refresh cooldown active. Feed is already up-to-date.",
      cooldownRemainingMs,
      newJobsCount: newJobs,
      lastSyncedAt: syncTime.toISOString(),
      status: syncStatus
    };
  }
  
  console.info(`Triggering manual job refresh for user ${userId}...`);
  try {
    const { syncAdzunaJobs } = await import("./job-providers/adzuna.provider.js");
    const { syncArbeitnowJobs } = await import("./job-providers/arbeitnow.provider.js");
    
    let count = 0;

    // Quick sync: Adzuna Page 1, 50 jobs
    try {
      const adzunaResult = await syncAdzunaJobs("developer", "in", 50, 1);
      count += adzunaResult.syncedCount || 0;
    } catch (err: any) {
      console.error("Manual refresh Adzuna sync failed:", err.message);
    }

    // Remotive is deliberately not fetched here: its terms limit fetches per day, so only the cron syncs it.

    // Quick sync: Arbeitnow
    try {
      const arbeitnowResult = await syncArbeitnowJobs();
      count += arbeitnowResult.syncedCount || 0;
    } catch (err: any) {
      console.error("Manual refresh Arbeitnow sync failed:", err.message);
    }
    
    await cleanupDuplicates();
    await cleanupExpiredJobs();
    
    if (count > 0) {
      await notifyUsersOfNewJobs(count);
    }
    
    lastSyncTime = now;
    lastNewJobsCount = count;
    lastSyncStatus = "success";
    await saveSyncStatusToDb(now, count, "success");
    
    return {
      success: true,
      message: count > 0 ? `${count} new jobs found!` : "No new jobs found. Feed is up-to-date.",
      newJobsCount: count,
      lastSyncedAt: now.toISOString(),
      cooldownRemainingMs: COOLDOWN_MS,
      status: "success"
    };
  } catch (error: any) {
    console.error("Manual job refresh failed:", error);
    lastSyncTime = now;
    lastNewJobsCount = 0;
    lastSyncStatus = "failed";
    await saveSyncStatusToDb(now, 0, "failed");
    throw new ApiError(500, `Job refresh failed: ${error.message}`);
  }
}

export async function getSyncStatus() {
  const COOLDOWN_MS = 60 * 1000;
  const now = new Date();
  const { lastSyncTime: syncTime, lastNewJobsCount: newJobs, lastSyncStatus: syncStatus } = await getOrLoadSyncStatus();
  const cooldownRemainingMs = syncTime
    ? Math.max(0, COOLDOWN_MS - (now.getTime() - syncTime.getTime()))
    : 0;

  return {
    lastSyncedAt: syncTime ? syncTime.toISOString() : null,
    cooldownRemainingMs,
    newJobsCount: newJobs,
    status: syncStatus
  };
}

/** Escape user text for a MongoDB $regex (written without backslash literals on purpose). */
function escapeRegex(text: string) {
  const special = ".*+?^${}()|[]" + String.fromCharCode(92);
  let out = "";
  for (const ch of text) out += special.includes(ch) ? String.fromCharCode(92) + ch : ch;
  return out;
}

/** Newest jobs ranked per request on a real database; older ones stay reachable through search filters. */
const MAX_LIST_CANDIDATES = 3000;
/** Only what filtering, scoring and sorting read; descriptions and other heavy text are fetched for the page only. */
const JOB_LIST_FIELDS = "title company location skillsRequired remoteType jobType sourceType source experienceRequired trustScore scamRiskScore salaryMin salaryMax expiresAt importedAt createdAt postedAt normalizedTitle matchScore";

export async function listJobs(query: any = {}) {
  await ensureSampleJobs();
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.max(1, Math.min(parseInt(query.limit, 10) || 20, 50));
  const search = query.search || query.role || "";
  
  let userSkills: string[] = [];
  let targetRoles: string[] = [];
  let userExpLevel = "fresher";
  let userExpectedSalary: number | null = null;
  let preferredLocations: string[] = [];
  let preferredJobTypes: string[] = [];
  let userLastJobsViewedAt: Date | null = null;
  const appliedJobIds = new Set<string>();
  const savedJobIds = new Set<string>();

  if (query.userId) {
    const profile = await findOneRecord("profiles", { userId: query.userId });
    if (profile) {
      userSkills = (profile.skills || []).map((s: string) => s.toLowerCase());
      targetRoles = (profile.targetRoles || []).map((s: string) => s.toLowerCase());
      userExpLevel = profile.experienceLevel || "fresher";
      userExpectedSalary = profile.expectedSalary || null;
      preferredLocations = (profile.preferredLocations || []).map((s: string) => s.toLowerCase());
      preferredJobTypes = (profile.preferredJobTypes || []).map((s: string) => s.toLowerCase());
      userLastJobsViewedAt = profile.lastJobsViewedAt || null;
    }

    let resumeForSkills = null;
    if (query.fromResume) {
      try {
        const candidate = await findRecordById("resumes", String(query.fromResume));
        resumeForSkills = candidate && String(candidate.userId) === String(query.userId) ? candidate : null;
      } catch (err) {
        // ignore
      }
    }
    if (!resumeForSkills) {
      resumeForSkills = await findOneRecord("resumes", { userId: query.userId, isBaseResume: true })
        || (await findRecords("resumes", { userId: query.userId }, { sort: { createdAt: -1 }, limit: 1 }))[0] || null;
    }
    if (resumeForSkills && resumeForSkills.parsedData) {
      const resumeSkills = (resumeForSkills.parsedData.skills || []).map((s: string) => s.toLowerCase());
      userSkills = Array.from(new Set([...userSkills, ...resumeSkills]));
    }

    const applications = await findRecords("applications", { userId: query.userId });
    applications.forEach((app: any) => {
      if (app.jobId) {
        if (app.status === "Saved") {
          savedJobIds.add(String(app.jobId));
        } else {
          appliedJobIds.add(String(app.jobId));
        }
      }
    });
  }

  // On a real database the jobs collection can be huge. Loading every job with its full text on each
  // request ran the server out of memory, so there we (1) push the search/simple filters into MongoDB,
  // (2) rank only the newest MAX_LIST_CANDIDATES jobs using lightweight fields, and (3) fetch full
  // documents for just the requested page. The in-memory store (dev/tests) keeps the original path.
  const dbMode = isDbReady();
  const dbFilter: Record<string, any> = {};
  if (dbMode) {
    if (search) {
      const rx = new RegExp(escapeRegex(String(search).trim()), "i");
      dbFilter.$or = [{ title: rx }, { company: rx }, { location: rx }, { skillsRequired: rx }];
    }
    if (query.remoteType) dbFilter.remoteType = String(query.remoteType);
    if (query.jobType) dbFilter.jobType = String(query.jobType);
    if (query.sourceType) dbFilter.sourceType = String(query.sourceType);
  }
  let jobs = dbMode
    ? await findRecords("jobs", dbFilter, { sort: { postedAt: -1 }, limit: MAX_LIST_CANDIDATES, select: JOB_LIST_FIELDS })
    : await findRecords("jobs", {}, { sort: { postedAt: -1 } });
  const candidateCapReached = dbMode && jobs.length >= MAX_LIST_CANDIDATES;
  
  // Exclude expired jobs (keep synced jobs even if expiresAt is in the past)
  const nowTime = Date.now();
  jobs = jobs.filter((job: any) => {
    if (!job.expiresAt) return true;
    const isSyncedJob = job.source === "Adzuna Jobs" || job.sourceType === "api-provider" || job.sourceType === "partner-feed";
    if (isSyncedJob) return true;
    return new Date(job.expiresAt).getTime() > nowTime;
  });

  // Exclude applied/saved jobs if user is authenticated and hideApplied toggle is active (defaulting to true)
  if (query.userId) {
    const hideApplied = query.hideApplied !== "false";
    if (hideApplied) {
      jobs = jobs.filter((job: any) => !appliedJobIds.has(String(job._id)) && !savedJobIds.has(String(job._id)));
    }
  }

  if (search) {
    const needle = String(search).toLowerCase();
    jobs = jobs.filter((job: any) => [job.title, job.company, job.location, ...(job.skillsRequired || [])].join(" ").toLowerCase().includes(needle));
  }
  if (query.remoteType) jobs = jobs.filter((job: any) => job.remoteType === query.remoteType);
  if (query.jobType) jobs = jobs.filter((job: any) => job.jobType === query.jobType);
  if (query.location) jobs = jobs.filter((job: any) => String(job.location || "").toLowerCase().includes(String(query.location).toLowerCase()));
  if (query.skill) jobs = jobs.filter((job: any) => (job.skillsRequired || []).some((skill: string) => skill.toLowerCase().includes(String(query.skill).toLowerCase())));
  if (query.company) jobs = jobs.filter((job: any) => String(job.company || "").toLowerCase().includes(String(query.company).toLowerCase()));
  if (query.sourceType) jobs = jobs.filter((job: any) => job.sourceType === query.sourceType);
  if (query.freshersOnly === "true") jobs = jobs.filter((job: any) => /fresh|0-1|0-2/i.test(job.experienceRequired));
  if (query.internshipOnly === "true") jobs = jobs.filter((job: any) => job.jobType === "Internship");
  if (query.trustMin) jobs = jobs.filter((job: any) => Number(job.trustScore || 0) >= Number(query.trustMin));
  if (query.salaryMin) jobs = jobs.filter((job: any) => Number(job.salaryMax || job.salaryMin || 0) >= Number(query.salaryMin));
  if (query.salaryMax) jobs = jobs.filter((job: any) => Number(job.salaryMin || job.salaryMax || 0) <= Number(query.salaryMax));
  if (query.experienceLevel) jobs = jobs.filter((job: any) => String(job.experienceRequired || "").toLowerCase().includes(String(query.experienceLevel).toLowerCase()));
  
  // Calculate dynamic match scores and badges
  const now = new Date();
  let enrichedJobs = jobs.map((job: any) => {
    const importedDate = new Date(job.importedAt || job.createdAt || now);
    const msSinceImport = now.getTime() - importedDate.getTime();
    let isNew = false;
    if (query.userId && userLastJobsViewedAt) {
      isNew = importedDate.getTime() > new Date(userLastJobsViewedAt).getTime();
    } else {
      isNew = msSinceImport < 24 * 60 * 60 * 1000;
    }
    const isRecentlyAdded = msSinceImport < 3 * 24 * 60 * 60 * 1000;
    
    let isExpiringSoon = false;
    if (job.expiresAt) {
      const msUntilExpire = new Date(job.expiresAt).getTime() - now.getTime();
      isExpiringSoon = msUntilExpire > 0 && msUntilExpire < 3 * 24 * 60 * 60 * 1000;
    }

    let matchScore = 0;
    const whyMatchedReasons: string[] = [];
    let matchedSkills: string[] = [];
    let missingSkills: string[] = [];

    const jobSkills = (job.skillsRequired || []).map((s: string) => s.trim());
    const jobSkillsLower = jobSkills.map((s: string) => s.toLowerCase());

    if (query.userId && (userSkills.length > 0 || targetRoles.length > 0)) {
      if (jobSkillsLower.length > 0) {
        matchedSkills = jobSkills.filter((s: string) => userSkills.includes(s.toLowerCase()));
        missingSkills = jobSkills.filter((s: string) => !userSkills.includes(s.toLowerCase()));
        const skillPct = matchedSkills.length / jobSkillsLower.length;
        matchScore += Math.round(skillPct * 50);
      } else {
        matchScore += 35;
      }

      const jobTitleLower = job.title.toLowerCase();
      const matchesRole = targetRoles.some(r => jobTitleLower.includes(r) || (job.normalizedTitle && job.normalizedTitle.toLowerCase().includes(r)));
      if (matchesRole) {
        matchScore += 20;
        whyMatchedReasons.push("Matches your target role preferences.");
      } else {
        matchScore += 5;
      }

      const jobExpLower = (job.experienceRequired || "").toLowerCase();
      let expFit = false;
      if (userExpLevel === "fresher") {
        if (/fresh|0-1|0-2|intern/i.test(jobExpLower)) expFit = true;
      } else if (userExpLevel === "junior") {
        if (/1-3|2-4|junior|0-2/i.test(jobExpLower)) expFit = true;
      } else if (userExpLevel === "mid") {
        if (/3-5|4-6|mid/i.test(jobExpLower)) expFit = true;
      } else if (userExpLevel === "senior") {
        if (/5\+|senior|lead|architect/i.test(jobExpLower)) expFit = true;
      }
      
      if (expFit) {
        matchScore += 15;
      } else {
        matchScore += 5;
      }

      const jobRemote = (job.remoteType || "").toLowerCase();
      const isRemotePref = preferredLocations.includes("remote") || preferredJobTypes.includes("remote");
      if (jobRemote === "remote" && isRemotePref) {
        matchScore += 10;
        whyMatchedReasons.push("Remote opportunity matching your preference.");
      } else {
        const jobLocLower = (job.location || "").toLowerCase();
        const matchesLoc = preferredLocations.some(l => jobLocLower.includes(l));
        if (matchesLoc) {
          matchScore += 10;
          whyMatchedReasons.push(`Located in your preferred city: ${job.location}`);
        } else {
          matchScore += 5;
        }
      }

      if (userExpectedSalary && job.salaryMin) {
        if (job.salaryMin >= userExpectedSalary) {
          matchScore += 5;
        } else {
          matchScore += 2;
        }
      } else {
        matchScore += 5;
      }
    } else {
      matchScore = job.matchScore || 0;
    }

    let whyMatched = "";
    if (matchedSkills.length > 0) {
      whyMatched = `Matches ${matchedSkills.length} skill${matchedSkills.length > 1 ? "s" : ""} from your profile: ${matchedSkills.slice(0, 4).join(", ")}.`;
    } else if (whyMatchedReasons.length > 0) {
      whyMatched = whyMatchedReasons[0];
    } else if (query.userId) {
      whyMatched = "Curated match based on your target role.";
    }

    return {
      ...job,
      matchScore,
      whyMatched,
      strongFitSkills: matchedSkills,
      missingSkills,
      isNew,
      isRecentlyAdded,
      isExpiringSoon,
      isSaved: query.userId ? savedJobIds.has(String(job._id)) : false,
      isApplied: query.userId ? appliedJobIds.has(String(job._id)) : false
    };
  });

  const sort = String(query.sort || (query.userId ? "match" : "postedAt"));
  enrichedJobs = enrichedJobs.sort((a: any, b: any) => {
    if (sort === "salary") return Number(b.salaryMax || 0) - Number(a.salaryMax || 0);
    if (sort === "trust") return Number(b.trustScore || 0) - Number(a.trustScore || 0);
    if (sort === "scamRisk") return Number(a.scamRiskScore || 0) - Number(b.scamRiskScore || 0);
    if (sort === "match") return Number(b.matchScore || 0) - Number(a.matchScore || 0);
    return new Date(b.postedAt || b.createdAt || 0).getTime() - new Date(a.postedAt || a.createdAt || 0).getTime();
  });

  const start = (page - 1) * limit;
  let items = enrichedJobs.slice(start, start + limit);
  if (dbMode && items.length > 0) {
    const full = await findRecords("jobs", { _id: { $in: items.map((item: any) => String(item._id)) } });
    const fullById = new Map(full.map((doc: any) => [String(doc._id), doc]));
    items = items.map((item: any) => ({ ...(fullById.get(String(item._id)) || {}), ...item }));
  }
  // When the candidate cap was hit, the real number of matches is larger than what we ranked.
  const total = candidateCapReached ? Math.max(enrichedJobs.length, await countRecords("jobs", dbFilter)) : enrichedJobs.length;
  return { items, page, limit, total };
}

export async function getJob(id: string) {
  await ensureSampleJobs();
  const job = await findRecordById("jobs", id);
  if (!job) throw new ApiError(404, "Job not found");
  return job;
}

export async function dailyFeed(query: any = {}) {
  const result = await listJobs({ ...query, limit: 12 });
  return {
    today: result.items.slice(0, 5),
    remote: result.items.filter((job: any) => job.remoteType === "Remote"),
    fresher: result.items.filter((job: any) => /fresh|0-1|0-2/i.test(job.experienceRequired)),
    internships: result.items.filter((job: any) => job.jobType === "Internship")
  };
}

export async function saveJob(userId: string, jobId: string) {
  const job = await getJob(jobId);
  return createApplication(userId, {
    jobId,
    company: job.company,
    role: job.title,
    applicationSource: job.source,
    status: "Saved"
  });
}

export async function createManualJob(input: any) {
  const normalized = normalizeJobSourceJob({ ...input, source: input.source || "Manual import" });
  let duplicate = normalized.canonicalKey ? await findOneRecord("jobs", { canonicalKey: normalized.canonicalKey }) : null;
  if (!duplicate) duplicate = await findOneRecord("jobs", { duplicateKey: normalized.duplicateKey });
  if (!duplicate) {
    duplicate = await findOneRecord("jobs", {
      normalizedTitle: normalized.normalizedTitle,
      normalizedCompany: normalized.normalizedCompany,
      location: normalized.location
    });
  }
  if (duplicate) {
    const merged = mergeJobRecords(duplicate, normalized, { preferIncoming: true });
    const updatedJob = await updateRecord("jobs", String(duplicate._id), merged);
    return {
      job: updatedJob,
      duplicate: true,
      mergedFromOtherSource: duplicate.source !== normalized.source,
      duplicateKey: normalized.duplicateKey
    };
  }
  const job = await createRecord("jobs", normalized);
  return { job, duplicate: false, duplicateKey: normalized.duplicateKey };
}

export async function previewCsvJobs(csv: string) {
  if (!csv || csv.length > 20000) throw new ApiError(400, "CSV preview requires content under 20KB");
  const rows = parseCsvPreview(csv);
  const jobs = await findRecords("jobs", {});
  return rows.map((row) => ({
    ...row,
    duplicate: jobs.some((job: any) => job.duplicateKey === row.duplicateKey)
  }));
}

function includesTerm(text: string, term: string) {
  const lowerText = text.toLowerCase();
  const lowerTerm = term.toLowerCase();
  if (/^[a-z0-9.+#-]+$/i.test(term)) return lowerText.includes(lowerTerm);
  return lowerTerm.split(/\s+/).every((part) => lowerText.includes(part));
}

function parseJobUrlHeuristically(url: string) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const hostParts = host.split(".");
    let company = hostParts[0];
    
    const pathParts = parsed.pathname.split("/").filter(Boolean);
    const isJobPortal = /lever\.co|greenhouse\.io|workable\.com|bamboohr\.com/i.test(host);
    
    if (isJobPortal && pathParts.length > 0) {
      company = pathParts[0];
    } else if (["jobs", "careers", "recruit", "recruiting", "app", "boards"].includes(company.toLowerCase()) && hostParts.length > 1) {
      company = hostParts[1];
    }
    company = company.charAt(0).toUpperCase() + company.slice(1);
    let title = "";
    for (const part of pathParts) {
      const cleaned = part.replace(/[^a-zA-Z]+/g, " ").trim();
      if (cleaned.length > 5) {
        if (/software|engineer|developer|manager|analyst|designer|architect|lead/i.test(cleaned)) {
          title = cleaned.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
          break;
        }
      }
    }
    if (!title && pathParts.length) {
      const lastPart = pathParts[pathParts.length - 1];
      title = lastPart.replace(/[^a-zA-Z]+/g, " ").trim().split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    }
    return {
      title: title || "Software Developer",
      company: company || "Hiring Company",
      location: "Remote",
      remoteType: "Remote",
      jobType: "Full-time",
      applyUrl: url,
      description: `Job listing imported from URL: ${url}`,
      skillsRequired: ["React", "Node.js", "TypeScript"],
      responsibilities: ["Develop and maintain software applications", "Collaborate on product integration workflows"],
      requirements: ["Strong programming fundamentals", "Good problem-solving skills"]
    };
  } catch {
    return null;
  }
}

function parseJobTextHeuristically(text: string) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  
  let title = "";
  const titleLine = lines.find(l => /^(job\s+)?title:|^(role|position):/i.test(l));
  if (titleLine) {
    title = titleLine.replace(/^(job\s+)?title:|^(role|position):/i, "").trim();
  } else {
    const commonRoles = [
      /software engineer/i, /full\s*stack/i, /frontend/i, /backend/i, /developer/i,
      /data scientist/i, /devops/i, /qa engineer/i, /product manager/i, /intern/i
    ];
    for (const line of lines.slice(0, 5)) {
      if (commonRoles.some(r => r.test(line)) && line.length < 60) {
        title = line;
        break;
      }
    }
  }
  if (!title) title = "Software Developer";

  let company = "";
  const companyLine = lines.find(l => /^company:|^organization:/i.test(l));
  if (companyLine) {
    company = companyLine.replace(/^company:|^organization:/i, "").trim();
  } else {
    const companyMatch = text.match(/at\s+([A-Z][a-zA-Z0-9\s]+?)(?:\s+is\s+looking|\s+seeks|\s+team|\.|\n)/);
    if (companyMatch) {
      company = companyMatch[1].trim();
    }
  }
  if (!company) company = "Hiring Company";

  let location = "Remote";
  let remoteType = "Remote";
  if (/hybrid/i.test(text)) {
    remoteType = "Hybrid";
    location = "Hybrid";
  } else if (/onsite|on-site/i.test(text)) {
    remoteType = "Onsite";
    location = "Office";
  }
  
  const cities = ["Bengaluru", "Bangalore", "Pune", "Hyderabad", "Mumbai", "Chennai", "Delhi", "Noida", "Gurugram", "San Francisco", "New York", "London"];
  for (const city of cities) {
    if (new RegExp(city, "i").test(text)) {
      location = city;
      break;
    }
  }

  let jobType = "Full-time";
  if (/internship|intern\b/i.test(text)) {
    jobType = "Internship";
  } else if (/contract|contractor/i.test(text)) {
    jobType = "Contract";
  } else if (/part-time|parttime/i.test(text)) {
    jobType = "Part-time";
  }

  const skillsRequired: string[] = [];
  technicalKeywordBank.forEach((skill) => {
    if (includesTerm(text, skill)) {
      skillsRequired.push(skill);
    }
  });

  const description = lines.slice(0, 3).join(" ").substring(0, 300) + "...";
  
  const responsibilities: string[] = [];
  const requirements: string[] = [];
  
  let section: "none" | "responsibilities" | "requirements" = "none";
  for (const line of lines) {
    if (/responsibility|responsibilities|what you will do|role duties|key tasks/i.test(line)) {
      section = "responsibilities";
      continue;
    }
    if (/requirement|requirements|what we look for|qualifications|experience required/i.test(line)) {
      section = "requirements";
      continue;
    }
    
    if (line.startsWith("-") || line.startsWith("*") || /^\d+\./.test(line)) {
      const cleanedLine = line.replace(/^[-*\d.]+\s*/, "").trim();
      if (section === "responsibilities" && responsibilities.length < 6) {
        responsibilities.push(cleanedLine);
      } else if (section === "requirements" && requirements.length < 6) {
        requirements.push(cleanedLine);
      }
    }
  }

  if (responsibilities.length === 0) {
    responsibilities.push("Design and implement feature components", "Collaborate on product integration workflows");
  }
  if (requirements.length === 0) {
    requirements.push("Strong core programming logic", "Familiarity with modern software tech stack");
  }

  return {
    title,
    company,
    location,
    remoteType,
    jobType,
    skillsRequired: skillsRequired.slice(0, 10),
    description,
    responsibilities,
    requirements
  };
}

export async function parseJobText(text: string, userId?: string) {
  const trimmed = text.trim();
  if (!trimmed) throw new ApiError(400, "Job text cannot be empty");

  if (/^https?:\/\//i.test(trimmed)) {
    const urlData = parseJobUrlHeuristically(trimmed);
    if (urlData) return urlData;
  }

  const isAiLive = Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
  const fallback = parseJobTextHeuristically(trimmed);
  if (isAiLive) {
    try {
      const parsedData = await aiService.parseJobText(userId, { text: trimmed, fallback });
      if (parsedData && (parsedData.title || parsedData.company)) {
        return {
          title: parsedData.title || fallback.title,
          company: parsedData.company || fallback.company,
          location: parsedData.location || fallback.location,
          remoteType: parsedData.remoteType || fallback.remoteType,
          jobType: parsedData.jobType || fallback.jobType,
          salaryMin: parsedData.salaryMin || undefined,
          salaryMax: parsedData.salaryMax || undefined,
          skillsRequired: parsedData.skillsRequired || fallback.skillsRequired,
          description: parsedData.description || fallback.description,
          responsibilities: parsedData.responsibilities || fallback.responsibilities,
          requirements: parsedData.requirements || fallback.requirements,
          applyUrl: parsedData.applyUrl || ""
        };
      }
    } catch (e) {
      console.warn("AI parsing failed, falling back to heuristics:", e);
    }
  }

  return fallback;
}

export function getJobSources() {
  return listJobSourceReadiness();
}

export async function cleanupExpiredJobs() {
  const now = new Date();
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  if (isDbReady() && mongoose.connection.db) {
    // Done inside MongoDB so no job is loaded into the Node heap. Same rule as below: synced jobs
    // that have not been seen in a sync for 14 days. Jobs with no date at all are never deleted.
    const lastSeen = { $ifNull: ["$lastSeenInSyncAt", { $ifNull: ["$lastSeenAt", { $ifNull: ["$importedAt", "$createdAt"] }] }] };
    const result = await mongoose.connection.db.collection("jobs").deleteMany({
      $or: [{ source: "Adzuna Jobs" }, { sourceType: { $in: ["api-provider", "partner-feed"] } }],
      $expr: { $and: [{ $ne: [lastSeen, null] }, { $lt: [lastSeen, fourteenDaysAgo] }] }
    });
    console.info(`Cleaned up ${result.deletedCount} expired or stale jobs.`);
    return { deletedCount: result.deletedCount };
  }

  const jobs = await findRecords("jobs", {});
  
  let deletedCount = 0;
  for (const job of jobs) {
    const isSyncedJob = job.source === "Adzuna Jobs" || job.sourceType === "api-provider" || job.sourceType === "partner-feed";
    
    if (isSyncedJob) {
      const lastSeen = job.lastSeenInSyncAt || job.lastSeenAt || job.importedAt || job.createdAt || now;
      const isStaleInSync = new Date(lastSeen).getTime() < fourteenDaysAgo.getTime();
      
      if (isStaleInSync) {
        await deleteRecord("jobs", String(job._id));
        deletedCount++;
      }
    }
  }
  
  console.info(`Cleaned up ${deletedCount} expired or stale jobs.`);
  return { deletedCount };
}

export async function updateLastJobsViewedAt(userId: string) {
  const profile = await findOneRecord("profiles", { userId });
  if (!profile) {
    return createRecord("profiles", { userId, lastJobsViewedAt: new Date() });
  }
  return updateRecord("profiles", String(profile._id), {
    ...profile,
    lastJobsViewedAt: new Date()
  });
}

export async function applyJob(userId: string, jobId: string) {
  const job = await getJob(jobId);
  const existingApp = await findOneRecord("applications", { userId, jobId });
  if (existingApp) {
    return updateApplicationStatus(userId, String(existingApp._id), "Applied");
  }
  return createApplication(userId, {
    jobId,
    company: job.company,
    role: job.title,
    applicationSource: job.source,
    status: "Applied"
  });
}

export async function runJobExpirationBackfill() {
  if (isDbReady() && mongoose.connection.db) {
    try {
      // One server-side update instead of loading every job and updating them one by one
      // (which ran the server out of memory on a large jobs collection).
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      const correctExpiry = { $add: ["$postedAt", thirtyDaysMs] };
      const currentExpiry = { $cond: [{ $eq: [{ $type: "$expiresAt" }, "date"] }, "$expiresAt", new Date(0)] };
      const result = await mongoose.connection.db.collection("jobs").updateMany(
        { postedAt: { $type: "date" }, $expr: { $gt: [{ $abs: { $subtract: [currentExpiry, correctExpiry] } }, 60000] } },
        [{ $set: { expiresAt: correctExpiry } }]
      );
      console.info(`[Migration] Recalculated expiresAt relative to postedAt for ${result.modifiedCount} jobs.`);
      return { updated: result.modifiedCount };
    } catch (e) {
      console.error("[Migration] Job expiration backfill failed:", e);
    }
  }
  return { updated: 0 };
}


