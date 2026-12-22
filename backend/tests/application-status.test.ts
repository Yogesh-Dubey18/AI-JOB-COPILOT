import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { resetMemoryStore } from "../src/utils/memoryStore.js";

beforeEach(() => resetMemoryStore());

async function signedIn(email: string) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ fullName: "Tracker User", email, password: "Password123!" }).expect(201);
  return agent;
}

describe("application status validation", () => {
  it("rejects a status the app does not know instead of storing it", async () => {
    const agent = await signedIn("status1@example.test");
    const created = await agent.post("/api/applications").send({ company: "Acme", role: "Dev", status: "Applied" }).expect(201);
    const id = created.body.data._id;

    for (const bad of ["Interviewing", "Discovered", "Tailored", "", "applied"]) {
      const res = await agent.patch(`/api/applications/${id}/status`).send({ status: bad });
      expect(res.status, `status "${bad}"`).toBe(400);
    }
    await agent.patch(`/api/applications/${id}/status`).send({}).expect(400);
    await agent.patch(`/api/applications/${id}`).send({ status: "Interviewing" }).expect(400);
    await agent.post("/api/applications").send({ company: "Beta", role: "Dev", status: "Discovered" }).expect(400);

    // The bad requests changed nothing.
    const fetched = await agent.get(`/api/applications/${id}`).expect(200);
    expect(fetched.body.data.status).toBe("Applied");
  });

  it("still accepts every real status", async () => {
    const agent = await signedIn("status2@example.test");
    const created = await agent.post("/api/applications").send({ company: "Acme", role: "Dev", status: "Saved" }).expect(201);
    const id = created.body.data._id;
    for (const ok of ["Applied", "Resume Viewed", "Interview Scheduled", "HR Call", "Assignment", "Technical Round 2", "Managerial Round", "Offer", "Selected", "Rejected", "Withdrawn", "Saved"]) {
      const res = await agent.patch(`/api/applications/${id}/status`).send({ status: ok });
      expect(res.status, `status "${ok}"`).toBe(200);
      expect(res.body.data.status).toBe(ok);
    }
  });

  it("honours a follow-up date sent as nextFollowUpDate", async () => {
    const agent = await signedIn("status3@example.test");
    const date = new Date(Date.now() + 9 * 86400000).toISOString();
    const created = await agent.post("/api/applications").send({ company: "Acme", role: "Dev", status: "Applied", nextFollowUpDate: date }).expect(201);
    expect(new Date(created.body.data.nextFollowUpDate).toISOString().slice(0, 10)).toBe(date.slice(0, 10));
  });

  it("keeps an upcoming follow-up date when the stage changes", async () => {
    const agent = await signedIn("status4@example.test");
    const date = new Date(Date.now() + 9 * 86400000).toISOString();
    const created = await agent.post("/api/applications").send({ company: "Acme", role: "Dev", status: "Applied", nextFollowUpDate: date }).expect(201);
    const moved = await agent.patch(`/api/applications/${created.body.data._id}/status`).send({ status: "Offer" }).expect(200);
    expect(new Date(moved.body.data.nextFollowUpDate).toISOString()).toBe(date);
  });

  it("replaces a past follow-up date with the new stage's default", async () => {
    const agent = await signedIn("status5@example.test");
    const past = new Date(Date.now() - 3 * 86400000).toISOString();
    const created = await agent.post("/api/applications").send({ company: "Acme", role: "Dev", status: "Applied", nextFollowUpDate: past }).expect(201);
    const moved = await agent.patch(`/api/applications/${created.body.data._id}/status`).send({ status: "Offer" }).expect(200);
    expect(new Date(moved.body.data.nextFollowUpDate).getTime()).toBeGreaterThan(Date.now());
  });
});
