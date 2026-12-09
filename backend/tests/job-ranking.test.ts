import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { createManualJob } from "../src/services/job.service.js";
import { rankJobsForResume } from "../src/services/job-match.service.js";
import { resetMemoryStore } from "../src/utils/memoryStore.js";
import { createRecord } from "../src/utils/repository.js";

const USER = "64b0000000000000000000aa";

beforeEach(() => resetMemoryStore());

async function addJob(title: string, company: string, description: string) {
  await createManualJob({ title, company, location: "Remote", description, applyUrl: `https://${company.toLowerCase()}.example/jobs`, source: "Remotive" });
}

describe("rankJobsForResume", () => {
  it("scores jobs by real skill overlap and ranks the best fit first", async () => {
    await addJob("Python Data Engineer", "Alpha", "We need Python, SQL, Airflow and Kubernetes experience.");
    await addJob("Frontend Developer", "Beta", "We need React, TypeScript and CSS experience.");
    await createRecord("resumes", { userId: USER, fileName: "cv.pdf", rawText: "Built apps with React and TypeScript and CSS.", parsedData: { skills: ["React", "TypeScript", "CSS"] } });

    const { hasResume, items } = await rankJobsForResume(USER);
    expect(hasResume).toBe(true);
    expect(items[0].company).toBe("Beta");
    expect(items[0].matchScore).toBeGreaterThan(items[1].matchScore ?? -1);
    expect(items[0].matchedSkills).toEqual(expect.arrayContaining(["React", "TypeScript"]));
    const alpha = items.find((job) => job.company === "Alpha")!;
    expect(alpha.missingSkills).toEqual(expect.arrayContaining(["Python", "Kubernetes"]));
    // Nothing the resume does not mention may appear as matched.
    expect(alpha.matchedSkills).not.toContain("Kubernetes");
  });

  it("never invents a score or missing skills when there is no resume", async () => {
    await addJob("Backend Engineer", "Gamma", "Node.js, PostgreSQL and Docker.");
    const { hasResume, items } = await rankJobsForResume(USER);
    expect(hasResume).toBe(false);
    expect(items.length).toBeGreaterThan(0);
    for (const job of items) {
      expect(job.matchScore).toBeNull();
      expect(job.missingSkills).toEqual([]);
      expect(job.matchedSkills).toEqual([]);
    }
  });

  it("leaves a job unrated when the posting lists no recognisable skills", async () => {
    await addJob("Office Helper", "Delta", "Friendly person wanted for the front desk.");
    await createRecord("resumes", { userId: USER, fileName: "cv.pdf", rawText: "React developer", parsedData: { skills: ["React"] } });
    const { items } = await rankJobsForResume(USER);
    expect(items.find((job) => job.company === "Delta")?.matchScore).toBeNull();
  });

  it("does not use a bare fallback company name or a fixed score", async () => {
    await addJob("Backend Engineer", "Gamma", "Node.js and Docker.");
    const { items } = await rankJobsForResume(undefined);
    expect(items.every((job) => job.company !== "Tech Innovations")).toBe(true);
    expect(items.every((job) => job.matchScore !== 88)).toBe(true);
  });
});

describe("legacy fabricated-resume route", () => {
  it("no longer exists, so nobody can download a resume built from made-up data", async () => {
    await addJob("Backend Engineer", "Gamma", "Node.js and Docker.");
    const { items } = await rankJobsForResume(undefined);
    const res = await request(app).post(`/api/jobs/${items[0].id}/tailor`).send({});
    expect(res.status).toBe(404);
    expect(res.headers["content-type"] ?? "").not.toContain("application/pdf");
  });
});
