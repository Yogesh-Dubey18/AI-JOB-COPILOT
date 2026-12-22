import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { addsNoNewFacts, composeBullet } from "../src/services/bullet-rewrite.service.js";
import { resetMemoryStore } from "../src/utils/memoryStore.js";

beforeEach(() => resetMemoryStore());

describe("composeBullet", () => {
  it("arranges only the candidate's answers", () => {
    expect(composeBullet({ did: "I rebuilt the dashboard.", how: "React", result: "cut load time by 40%" })).toBe("Rebuilt the dashboard using React, which cut load time by 40%");
    expect(composeBullet({ did: "Built a job tracker", how: "with Node.js" })).toBe("Built a job tracker with Node.js");
    expect(composeBullet({ how: "React" })).toBe("");
  });
});

describe("fact guard for AI rewrites", () => {
  const source = "Built a job tracker. React and Node.js. used by 30 students";
  it("accepts a rewording of the same facts", () => {
    expect(addsNoNewFacts("Developed a job tracker with React and Node.js for 30 students", source)).toBe(true);
  });
  it("rejects an invented number or tool", () => {
    expect(addsNoNewFacts("Developed a job tracker for 500 students", source)).toBe(false);
    expect(addsNoNewFacts("Developed a job tracker with React and Kubernetes", source)).toBe(false);
  });
});

describe("rewrite endpoint", () => {
  it("returns a suggestion for the owner only and asks for the facts first", async () => {
    const owner = request.agent(app);
    await owner.post("/api/auth/register").send({ fullName: "Owner", email: "rw1@example.test", password: "Password123!" }).expect(201);
    const upload = await owner.post("/api/resumes/upload").attach("resume", Buffer.from("Owner\nSkills\nReact\nProjects\nShop\n- Built a cart"), "cv.txt").expect(201);
    const url = `/api/resumes/${upload.body.data._id}/rewrite-bullet`;

    const res = await owner.post(url).send({ bullet: "Built a cart", answers: { did: "Built the shopping cart", how: "React" } }).expect(200);
    expect(res.body.data).toEqual({ suggestion: "Built the shopping cart using React", usedAi: false });
    await owner.post(url).send({ bullet: "Built a cart", answers: {} }).expect(400);

    const other = request.agent(app);
    await other.post("/api/auth/register").send({ fullName: "Other", email: "rw2@example.test", password: "Password123!" }).expect(201);
    await other.post(url).send({ bullet: "x", answers: { did: "y" } }).expect(404);
  });
});
