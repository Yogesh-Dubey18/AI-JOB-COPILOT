import { describe, expect, it } from "vitest";
import { fromForm, missingFields, toForm } from "@/lib/resume-form";
import { pickResumeId, setActiveResumeId } from "@/lib/active-resume";

const parsed = {
  name: "Asha",
  email: "asha@gmail.com",
  phone: "9876543210",
  skills: ["React", "Node.js"],
  experience: [{ role: "Developer", company: "Acme", location: "Pune", bullets: ["Cut load time by 40%", "Built a chart"] }],
  projects: [],
  education: [{ degree: "BTech", college: "ABC College", cgpa: "8.1" }]
};

describe("resume check form", () => {
  it("round-trips the data without losing fields the form does not show", () => {
    const back = fromForm(toForm(parsed));
    expect(back.experience[0]).toEqual({ role: "Developer", company: "Acme", location: "Pune", bullets: ["Cut load time by 40%", "Built a chart"] });
    expect(back.education[0]).toMatchObject({ degree: "BTech", college: "ABC College", institution: "ABC College", cgpa: "8.1" });
    expect(back.skills).toEqual(["React", "Node.js"]);
  });

  it("turns edited lines into bullets and drops empty entries", () => {
    const form = toForm(parsed);
    form.experience[0].bulletText = "One\n\n  Two  ";
    form.projects.push({});
    const back = fromForm(form);
    expect(back.experience[0].bullets).toEqual(["One", "Two"]);
    expect(back.projects).toEqual([]);
  });

  it("lists what is missing, and accepts projects in place of experience", () => {
    expect(missingFields(toForm({}))).toEqual(["name", "email", "phone", "skills", "experience or projects", "education"]);
    expect(missingFields(toForm({ ...parsed, experience: [], projects: [{ name: "X" }] }))).toEqual([]);
  });

  it("keeps the chosen resume, falling back to the newest", () => {
    const list = [{ _id: "new" }, { _id: "old" }];
    setActiveResumeId("old");
    expect(pickResumeId(list)).toBe("old");
    setActiveResumeId("deleted");
    expect(pickResumeId(list)).toBe("new");
    expect(pickResumeId([])).toBe("");
  });
});
