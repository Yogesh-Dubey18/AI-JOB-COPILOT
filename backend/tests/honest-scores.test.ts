import { beforeEach, describe, expect, it } from "vitest";
import { calculateGradeAndBreakdown, generateWorldClassResume } from "../src/services/resume-analysis.service.js";
import { scoreResumeForRole } from "../src/services/ats-scoring.service.js";
import { resetMemoryStore } from "../src/utils/memoryStore.js";
import { createRecord } from "../src/utils/repository.js";

beforeEach(() => resetMemoryStore());

describe("resume score breakdown", () => {
  it("never fabricates a breakdown from the total score", () => {
    const { scoreBreakdown, letterGrade } = calculateGradeAndBreakdown(80);
    expect(letterGrade).toBe("A");
    expect(scoreBreakdown).toBeUndefined();
  });

  it("passes through a measured breakdown unchanged", () => {
    const measured = { summary: 40, skills: 72, formatting: 90 };
    expect(calculateGradeAndBreakdown(70, measured).scoreBreakdown).toEqual(measured);
  });

  it("ignores an empty breakdown instead of filling it with defaults", () => {
    expect(calculateGradeAndBreakdown(55, {}).scoreBreakdown).toBeUndefined();
  });
});

describe("tailored resume 'before' score", () => {
  it("is the real local score of the untouched resume, not a constant 70", async () => {
    const user = await createRecord("users", { fullName: "Score User", email: "score@example.test", passwordHash: "x" });
    const resume = await createRecord("resumes", {
      userId: String(user._id),
      fileName: "cv.pdf",
      rawText: "Short",
      parsedData: { name: "Score User", skills: [], experience: [], projects: [], education: [] }
    });
    const expected = (await scoreResumeForRole(resume, "Full Stack Developer")).atsScore;
    const result = await generateWorldClassResume(String(user._id), String(resume._id), "Full Stack Developer");
    expect(result.beforeAtsScore).toBe(expected);
    expect(typeof result.beforeAtsScore).toBe("number");
  });
});

describe("job-search health score", () => {
  it("is null for an account with no data instead of a made-up number", async () => {
    const { getJobSearchIntelligence } = await import("../src/services/job-search-intelligence.service.js");
    const result = await getJobSearchIntelligence("64b0000000000000000000bb");
    expect(result.healthScore).toBeNull();
    expect(result.healthLevel).toBe("Not enough data");
    expect(result.scoreBreakdown).toEqual({});
    expect(result.summary).toMatch(/Not enough data/);
  });

  it("only counts components that have real data", async () => {
    const { getJobSearchIntelligence } = await import("../src/services/job-search-intelligence.service.js");
    const userId = "64b0000000000000000000cc";
    await createRecord("resumeAnalyses", { userId, atsScore: 60, missingKeywords: [] });
    const result = await getJobSearchIntelligence(userId);
    // Only the resume (60) and skill focus (100) are measured; follow-up hygiene must not pad the score.
    expect(Object.keys(result.scoreBreakdown).sort()).toEqual(["resume", "skillFocus"]);
    expect(result.healthScore).toBe(Math.round((60 * 0.2 + 100 * 0.1) / 0.3));
  });
});

describe("job match with no skills in the posting", () => {
  it("returns no score instead of a default-only number like 21%", async () => {
    const { matchJob } = await import("../src/services/job-match.service.js");
    const user = await createRecord("users", { fullName: "Match User", email: "match@example.test", passwordHash: "x" });
    const resume = await createRecord("resumes", {
      userId: String(user._id), fileName: "cv.txt", rawText: "React and TypeScript developer",
      parsedData: { name: "Match User", skills: ["React", "TypeScript"] }
    });
    const job = await createRecord("jobs", {
      title: "Office Helper", company: "Delta", location: "Pune", description: "Friendly person wanted for the front desk.",
      skillsRequired: [], applyUrl: "https://delta.example/jobs", source: "Manual import", status: "active"
    });
    const result: any = await matchJob(String(user._id), String(job._id), String(resume._id));
    expect(result.matchScore).toBeNull();
    expect(result.applyReadinessScore).toBeNull();
    expect(result.recommendationReason).toMatch(/cannot be calculated/);
    // The location/salary/experience breakdowns are still real and still returned.
    expect(result.locationFit.score).toBeTypeOf("number");
  });

  it("still scores a posting that lists skills", async () => {
    const { matchJob } = await import("../src/services/job-match.service.js");
    const user = await createRecord("users", { fullName: "Match User 2", email: "match2@example.test", passwordHash: "x" });
    const resume = await createRecord("resumes", {
      userId: String(user._id), fileName: "cv.txt", rawText: "React and TypeScript developer",
      parsedData: { name: "Match User 2", skills: ["React", "TypeScript"] }
    });
    const job = await createRecord("jobs", {
      title: "Frontend Dev", company: "Beta", location: "Remote", description: "We use React and TypeScript daily.",
      skillsRequired: ["React", "TypeScript"], applyUrl: "https://beta.example/jobs", source: "Manual import", status: "active"
    });
    const result: any = await matchJob(String(user._id), String(job._id), String(resume._id));
    expect(typeof result.matchScore).toBe("number");
    expect(result.matchScore).toBeGreaterThan(40);
  });
});
