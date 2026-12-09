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
