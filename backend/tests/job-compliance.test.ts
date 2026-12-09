import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

import axios from "axios";
import { syncJobicyJobs } from "../src/services/job-providers/jobicy.provider.js";
import { isSourceFetchAllowed, runTrackedSync } from "../src/services/job-sync.service.js";
import { refreshJobs } from "../src/services/job.service.js";
import { resetMemoryStore } from "../src/utils/memoryStore.js";
import { createRecord, findRecords } from "../src/utils/repository.js";

const mockedGet = vi.mocked(axios.get);
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  resetMemoryStore();
  mockedGet.mockReset();
});

async function addRun(source: string, hoursAgo: number, now: number) {
  await createRecord("jobSyncRuns", { source, status: "completed", startedAt: new Date(now - hoursAgo * HOUR) });
}

describe("provider fetch limits", () => {
  it("allows Remotive at most four times a day, spaced apart", async () => {
    const now = Date.now();
    expect(await isSourceFetchAllowed("remotive", now)).toBe(true);
    await addRun("remotive", 1, now);
    expect(await isSourceFetchAllowed("remotive", now)).toBe(false);
    resetMemoryStore();
    for (const hoursAgo of [6, 12, 18]) await addRun("remotive", hoursAgo, now);
    expect(await isSourceFetchAllowed("remotive", now)).toBe(true);
    await addRun("remotive", 23, now);
    expect(await isSourceFetchAllowed("remotive", now)).toBe(false);
  });

  it("does not call or record a provider that is over its limit", async () => {
    const run = vi.fn(async () => ({ syncedCount: 1 }));
    await runTrackedSync("jobicy", "cron", run);
    const second = await runTrackedSync("jobicy", "startup", run);
    expect(second.status).toBe("skipped");
    expect(run).toHaveBeenCalledTimes(1);
    expect(await findRecords("jobSyncRuns", {})).toHaveLength(1);
  });

  it("a user-triggered refresh never fetches Remotive", async () => {
    mockedGet.mockResolvedValue({ data: {} });
    await refreshJobs("user-1");
    const urls = mockedGet.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("remotive"))).toBe(false);
    expect(urls.some((url) => url.includes("arbeitnow"))).toBe(true);
  });
});

describe("Jobicy provider", () => {
  const raw = {
    id: 5, url: "https://jobicy.com/jobs/5-dev", jobTitle: "Backend Developer &#8211; Platform", companyName: "Acme", jobGeo: "Anywhere",
    jobIndustry: ["Software Engineering"], jobType: ["full-time"], jobLevel: "Senior", jobDescription: "<p>Work with Node.js and PostgreSQL.</p>",
    salaryMin: 5000, salaryMax: 7000, salaryCurrency: "EUR", salaryPeriod: "monthly", pubDate: new Date().toISOString(), expiryDate: null
  };

  it("keeps the Jobicy apply link and annualises salary", async () => {
    mockedGet.mockResolvedValueOnce({ data: { jobs: [raw, { ...raw, id: 6, url: "" }] } });
    const result = await syncJobicyJobs();
    expect(result.syncedCount).toBe(1);
    const [job] = await findRecords("jobs", {});
    expect(job.source).toBe("Jobicy");
    expect(job.sourceType).toBe("api-provider");
    expect(job.applyUrl).toBe(raw.url);
    expect(job.salaryMin).toBe(60000);
    expect(job.salaryMax).toBe(84000);
    expect(job.currency).toBe("EUR");
    expect(job.experienceRequired).toBe("5+ years");
    expect(job.remoteType).toBe("Remote");
    expect(job.skillsRequired).toEqual(expect.arrayContaining(["Node.js", "PostgreSQL"]));
  });

  it("does not guess salaries for unusual pay periods, and reports errors", async () => {
    mockedGet.mockResolvedValueOnce({ data: { jobs: [{ ...raw, salaryPeriod: "weekly" }] } });
    await syncJobicyJobs();
    expect((await findRecords("jobs", {}))[0].salaryMin).toBeUndefined();
    mockedGet.mockRejectedValueOnce(new Error("blocked"));
    expect((await syncJobicyJobs()).error).toBe("blocked");
  });
});

describe("job source readiness", () => {
  it("lists every live feed we actually sync from, including Jobicy", async () => {
    const { listJobSourceReadiness } = await import("../src/services/job-source.service.js");
    const live = listJobSourceReadiness().externalProviders.filter((source: any) => source.isLive).map((source: any) => source.name);
    expect(live).toEqual(expect.arrayContaining(["Remotive Jobs API", "Arbeitnow Jobs API", "Jobicy Jobs API"]));
  });
});
