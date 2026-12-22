/** Converts stored parsed resume data to editable text fields and back, keeping fields the form does not show. */
export type SectionKey = "experience" | "projects" | "education";
type Entry = Record<string, any>;

export type ResumeForm = {
  name: string;
  email: string;
  phone: string;
  links: string;
  summary: string;
  skills: string;
  certifications: string;
  experience: Entry[];
  projects: Entry[];
  education: Entry[];
};

const lines = (value: unknown) => String(value || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

export function toForm(parsed: any): ResumeForm {
  const withBullets = (entry: any): Entry =>
    typeof entry === "string" ? { bulletText: entry } : { ...entry, bulletText: list(entry?.bullets).join("\n") };
  return {
    name: parsed?.name || "",
    email: parsed?.email || "",
    phone: parsed?.phone || "",
    links: list(parsed?.links).join("\n"),
    summary: parsed?.summary || "",
    skills: list(parsed?.skills).join(", "),
    certifications: list(parsed?.certifications).join("\n"),
    experience: list(parsed?.experience).map(withBullets),
    projects: list(parsed?.projects).map(withBullets),
    education: list(parsed?.education).map((entry: any) =>
      typeof entry === "string"
        ? { degree: entry }
        : { ...entry, institution: entry?.institution || entry?.college || "", year: entry?.year || entry?.duration || "" })
  };
}

export function fromForm(form: ResumeForm) {
  const hasContent = (entry: Entry) => Object.values(entry).some((value) => (Array.isArray(value) ? value.length : String(value || "").trim()));
  const fromBullets = ({ bulletText, ...entry }: Entry): Entry => ({ ...entry, bullets: lines(bulletText) });
  return {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    links: lines(form.links),
    summary: form.summary.trim(),
    skills: Array.from(new Set(form.skills.split(/[,\n]/).map((skill) => skill.trim()).filter(Boolean))),
    certifications: lines(form.certifications),
    experience: form.experience.map(fromBullets).filter(hasContent),
    projects: form.projects.map(fromBullets).filter(hasContent),
    education: form.education.map((entry) => (entry.college !== undefined ? { ...entry, college: entry.institution } : entry)).filter(hasContent)
  };
}

/** What a recruiter expects that was not found. Experience or projects is enough, so freshers are not nagged. */
export function missingFields(form: ResumeForm): string[] {
  const missing: string[] = [];
  if (!form.name.trim()) missing.push("name");
  if (!form.email.trim()) missing.push("email");
  if (!form.phone.trim()) missing.push("phone");
  if (!form.skills.trim()) missing.push("skills");
  if (!form.experience.length && !form.projects.length) missing.push("experience or projects");
  if (!form.education.length) missing.push("education");
  return missing;
}
