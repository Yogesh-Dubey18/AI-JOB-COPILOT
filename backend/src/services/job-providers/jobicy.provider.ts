import axios from "axios";
import { createManualJob } from "../job.service.js";
import { enrichJobFields, stripHtml, toAnnual } from "../job-normalizer.js";

// Terms (https://jobicy.com/jobs-rss-feed): credit Jobicy, keep apply links pointing at the Jobicy job URL,
// and start at most one automated pass per hour (enforced in job-sync.service).
const JOBICY_URL = "https://jobicy.com/api/jobs";

function annualSalary(raw: any) {
  const min = Number(raw.salaryMin) > 0 ? Number(raw.salaryMin) : undefined;
  const max = Number(raw.salaryMax) > 0 ? Number(raw.salaryMax) : undefined;
  if (min === undefined && max === undefined) return {};
  const period = String(raw.salaryPeriod || "").toLowerCase();
  // Weekly, daily or unknown periods are skipped rather than guessed.
  if (period && !/year|annual|month|hour/.test(period)) return {};
  return toAnnual({ min, max, period: /hour/.test(period) ? "hour" : /month/.test(period) ? "month" : "year" });
}

export async function syncJobicyJobs(count = 100) {
  try {
    const response = await axios.get(JOBICY_URL, { params: { count: Math.max(1, Math.min(count, 100)) }, timeout: 30_000 });
    const results = response.data?.jobs || [];
    let syncedCount = 0;

    for (const rawJob of results) {
      const applyUrl = String(rawJob.url || "").trim();
      const companyName = stripHtml(rawJob.companyName);
      const title = stripHtml(rawJob.jobTitle);
      if (!applyUrl || !companyName || !title) continue;

      const salary = annualSalary(rawJob);
      const fields = enrichJobFields({
        title,
        description: rawJob.jobDescription || rawJob.jobExcerpt,
        tags: Array.isArray(rawJob.jobIndustry) ? rawJob.jobIndustry.map(stripHtml) : [],
        jobTypeHint: rawJob.jobType,
        remoteHint: true,
        salaryMin: salary.min,
        salaryMax: salary.max,
        defaultCurrency: String(rawJob.salaryCurrency || "USD")
      });
      const level = String(rawJob.jobLevel || "").toLowerCase();
      const experienceRequired = fields.experienceRequired !== "Not specified" ? fields.experienceRequired
        : /senior|lead|director|executive/.test(level) ? "5+ years"
        : /entry|junior/.test(level) ? "0-1 years"
        : /mid/.test(level) ? "3-5 years"
        : fields.experienceRequired;

      const published = new Date(rawJob.pubDate || Date.now());
      const postedAt = Number.isNaN(published.getTime()) ? new Date() : published;
      const expiry = rawJob.expiryDate ? new Date(rawJob.expiryDate) : null;
      const expiresAt = expiry && !Number.isNaN(expiry.getTime()) ? expiry : new Date(postedAt.getTime() + 30 * 24 * 60 * 60 * 1000);

      const syncResult = await createManualJob({
        title: fields.title,
        company: companyName,
        location: stripHtml(rawJob.jobGeo) || "Remote",
        remoteType: fields.remoteType,
        jobType: fields.jobType,
        experienceRequired,
        salaryMin: fields.salaryMin,
        salaryMax: fields.salaryMax,
        currency: fields.currency,
        description: fields.description,
        responsibilities: [],
        requirements: [],
        skillsRequired: fields.skillsRequired,
        applyUrl,
        externalId: String(rawJob.id || ""),
        source: "Jobicy",
        sourceType: "api-provider",
        postedAt,
        expiresAt
      });
      if (!syncResult.duplicate) syncedCount++;
    }

    console.info(`Jobicy sync completed: successfully imported ${syncedCount} new jobs.`);
    return { syncedCount, message: "Sync successful" };
  } catch (error: any) {
    console.error("Jobicy API sync error:", error.message);
    return { syncedCount: 0, error: error.message };
  }
}
