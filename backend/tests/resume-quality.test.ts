import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { reviewBullet, reviewResumeBullets } from "../src/services/bullet-review.service.js";
import { scoreResumeForRole } from "../src/services/ats-scoring.service.js";
import { resetMemoryStore } from "../src/utils/memoryStore.js";

beforeEach(() => resetMemoryStore());

const codes = (text: string) => reviewBullet(text).map((issue) => issue.code);

describe("bullet review", () => {
  it("passes a strong, measured bullet", () => {
    expect(codes("Reduced checkout load time by 40% by lazy loading product images")).toEqual([]);
  });
  it("flags weak openers, missing numbers and pronouns", () => {
    expect(codes("Responsible for the website and I maintained it daily")).toEqual(expect.arrayContaining(["weak-opener", "no-number", "first-person"]));
  });
  it("does not treat a version number as a measured result", () => {
    expect(codes("Built the admin dashboard using React 18 and ES6 modules")).toContain("no-number");
  });
  it("reports each bullet with where it lives", () => {
    const review = reviewResumeBullets({ projects: [{ name: "Shop", bullets: ["Built a cart", "Cut API errors by 30% after adding request validation"] }] });
    expect(review.total).toBe(2);
    expect(review.clean).toBe(1);
    expect(review.items[0]).toMatchObject({ section: "projects", entryIndex: 0, bulletIndex: 0, entry: "Shop" });
  });
});

describe("resume scoring", () => {
  const base = { name: "Asha Rao", phone: "9876543210", skills: ["React"], education: [{}], projects: [] as any[] };

  it("counts quantified bullets one by one", async () => {
    const bullets = ["Cut load time by 40%", "Improved uptime by 20%", "Reduced errors by 30%"];
    const result = await scoreResumeForRole({ rawText: "x", parsedData: { ...base, projects: [{ bullets }] } }, "Frontend Developer");
    expect(result.categoryScores.content.why).toContain("3 quantified bullet");
  });

  it("does not penalise an ordinary Gmail address", async () => {
    const at = async (email: string) => (await scoreResumeForRole({ rawText: email, parsedData: { ...base, email } }, "Frontend Developer")).categoryScores.bestPractices.score;
    expect(await at("asha.rao@gmail.com")).toBe(await at("asha.rao@asharao.dev"));
  });
});

describe("applying a suggestion", () => {
  async function setup() {
    const agent = request.agent(app);
    await agent.post("/api/auth/register").send({ fullName: "Resume User", email: "resume-q@example.test", password: "Password123!" }).expect(201);
    const text = ["Resume User", "resume-q@example.test", "Summary", "Developer", "Skills", "React, Node.js", "Projects", "Shop App", "- Built a cart for the shop"].join("\n");
    const upload = await agent.post("/api/resumes/upload").attach("resume", Buffer.from(text), "cv.txt").expect(201);
    return { agent, id: upload.body.data._id as string };
  }

  it("saves the change instead of only pretending to", async () => {
    const { agent, id } = await setup();
    await agent.post(`/api/resumes/${id}/apply-improvement`).send({ improvementId: "1", section: "SUMMARY", newContent: "Frontend developer who builds shop interfaces." }).expect(200);
    const stored = await agent.get(`/api/resumes/${id}`).expect(200);
    expect(stored.body.data.parsedData.summary).toBe("Frontend developer who builds shop interfaces.");
  });

  it("refuses an empty replacement or text it cannot find", async () => {
    const { agent, id } = await setup();
    await agent.post(`/api/resumes/${id}/apply-improvement`).send({ improvementId: "1", section: "SUMMARY", newContent: "" }).expect(400);
    await agent.post(`/api/resumes/${id}/apply-improvement`).send({ improvementId: "2", section: "EXPERIENCE", newContent: "Anything", currentContent: "Not in this resume" }).expect(409);
  });
});

describe("resume parsing keeps the candidate's facts", () => {
  const text = [
    "Asha Rao", "asha@gmail.com", "Summary", "Developer who cut build times by 30% last year.",
    "Experience", "Frontend Developer, Acme Labs", "- Reduced page load time by 40% by lazy loading charts",
    "Projects", "Job Tracker", "- Improved test coverage to 85%"
  ].join("\n");

  it("keeps percentages in the summary, experience and projects", async () => {
    const { parseResumeText } = await import("../src/services/resume-parser.service.js");
    const parsed: any = parseResumeText(text);
    expect(parsed.summary).toContain("30%");
    expect(JSON.stringify(parsed.experience)).toContain("40%");
    expect(JSON.stringify(parsed.projects)).toContain("85%");
  });

  it("reads 'Role, Company' as a heading, not as a bullet", async () => {
    const { parseResumeText } = await import("../src/services/resume-parser.service.js");
    const [job] = (parseResumeText(text) as any).experience;
    expect(job.role).toBe("Frontend Developer");
    expect(job.company).toBe("Acme Labs");
    expect(job.bullets).toEqual(["Reduced page load time by 40% by lazy loading charts"]);
  });
});

describe("PDF text cleaning", () => {
  it("keeps percentages in the exported resume", async () => {
    const { sanitizePdfText } = await import("../src/services/pdf-export.service.js");
    expect(sanitizePdfText("Reduced load time by 40%")).toContain("40%");
  });
});

describe("address detection", () => {
  it("does not print a job line as the candidate's address", async () => {
    const { parseResumeText } = await import("../src/services/resume-parser.service.js");
    const parsed: any = parseResumeText("Asha Rao\nasha@gmail.com\nSkills\nReact\nExperience\nFrontend Developer, Acme Labs\n- Built a chart");
    expect(parsed.location || "").toBe("");
  });
  it("still reads an address from the header", async () => {
    const { parseResumeText } = await import("../src/services/resume-parser.service.js");
    const parsed: any = parseResumeText("Asha Rao\nPune, Maharashtra\nasha@gmail.com\nSkills\nReact");
    expect(parsed.location).toBe("Pune, Maharashtra");
  });
});
