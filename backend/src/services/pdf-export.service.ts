import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";
import PDFDocument from "pdfkit";
import { ApiError } from "../utils/ApiError.js";
import { createRecord, findRecordById, findRecords, findOneRecord } from "../utils/repository.js";
import { uploadFile, getSignedUrl, getProvider } from "./storage.service.js";

/** Brand generated PDFs as AI Job Copilot in document metadata (no visible watermark is added). */
export const PDF_CREATOR = "AI Job Copilot";
export function brandPdfDocument(doc: PDFKit.PDFDocument, title?: string, author?: string) {
  doc.info.Creator = PDF_CREATOR;
  const cleanTitle = String(title || "").trim();
  const cleanAuthor = String(author || "").trim();
  if (cleanTitle) doc.info.Title = cleanTitle;
  if (cleanAuthor) doc.info.Author = cleanAuthor;
}

export type PdfExportType = "resume" | "tailored-resume" | "application-kit" | "portfolio" | "interview-prep";

type PdfSection = {
  heading: string;
  lines: unknown[];
};

const renderer = "native-basic-pdf";
const exportDir = () => path.join(process.cwd(), "uploads", "exports");

function normalizeId(value: unknown) {
  if (value && typeof value === "object" && "_id" in value) return String((value as any)._id);
  return String(value || "");
}

function assertOwned(record: any, userId: string, label: string) {
  if (!record || normalizeId(record.userId) !== normalizeId(userId)) {
    throw new ApiError(404, `${label} not found`);
  }
  return record;
}

function safeSegment(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 80) || "export";
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === "string") return value.split(/\r?\n|;/).map((item) => item.trim()).filter(Boolean);
  if (value == null) return [];
  return [value];
}

function stringify(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(stringify).filter(Boolean).join(", ");
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    return Object.entries(object)
      .filter(([, item]) => item != null && item !== "")
      .map(([key, item]) => `${key}: ${stringify(item)}`)
      .join(" | ");
  }
  return String(value);
}

export function sanitizePdfText(val: unknown): string {
  if (val == null) return "";
  let str = String(val);

  str = str
    .replace(/\u20B9/g, "INR ")
    .replace(/[\u2014\u2013]/g, " - ")
    .replace(/[\u2022\u2023\u25E6\u2043\u2219\u00B7]/g, " - ")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/%¸/g, "");

  str = str.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, " ");
  return str.replace(/[ \t]+/g, " ").trim();
}

function cleanPdfString(val: unknown): string {
  if (val == null) return "";
  let str = String(val)
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}📌🛠💻🎯📚🧑💻❖✦➢➤▪▫]/gu, "").replace(/%¸/g, "")
    .replace(/\bMarcket\b/gi, "Market")
    .replace(/\bWesite\b/gi, "Website")
    .replace(/\bFullStack\b/gi, "Full Stack")
    .replace(/\bDevelopemnt\b/gi, "Development")
    .replace(/\bEnginer\b/gi, "Engineer")
    .replace(/\s{2,}/g, " ");
  return sanitizePdfText(str);
}

export function resolveCandidateRealName(sourceName: string | undefined, userFullName: string | undefined, userEmail: string | undefined): string {
  if (sourceName && sourceName.trim().length > 0 && sourceName.toLowerCase() !== "candidate" && sourceName.toLowerCase() !== "sample candidate") {
    return cleanPdfString(sourceName.trim());
  }
  if (userFullName && userFullName.trim().length > 0 && userFullName.toLowerCase() !== "candidate" && userFullName.toLowerCase() !== "sample candidate") {
    return cleanPdfString(userFullName.trim());
  }
  if (userEmail && userEmail.includes("@")) {
    const local = userEmail.split("@")[0].trim();
    if (local && local.toLowerCase() !== "candidate") return cleanPdfString(local);
  }
  return "Candidate";
}

export function cleanProjectName(rawName: unknown): string {
  if (!rawName) return "Project";
  const strVal = typeof rawName === "string" ? rawName : stringify(rawName);
  let clean = cleanPdfString(strVal);
  if (clean.includes(" - (") || clean.includes(" | (")) {
    clean = clean.split(/\s*[-|]\s*\(/)[0].trim();
  }
  return clean.replace(/^project:\s*/i, "").replace(/\bMarcket\b/gi, "Market").trim() || "Project";
}

export function cleanProjectTech(rawTech: unknown): string {
  if (!rawTech) return "";
  const strVal = typeof rawTech === "string" ? rawTech : stringify(rawTech);
  const cleaned = cleanPdfString(strVal);
  if (!cleaned) return "";
  
  if (cleaned.length < 80 && !cleaned.includes("(") && !cleaned.includes(" - (")) {
    return cleaned.replace(/^tech\s*stack:\s*/i, "").replace(/^\|\s*/, "").replace(/\s+-\s+/g, " · ").trim();
  }

  const matches = cleaned.match(/\b(React\.js|React|Next\.js|TypeScript|JavaScript|Node\.js|Express\.js|Express|Python|Java|Go|Golang|Ruby on Rails|Ruby|Rails|PostgreSQL|MySQL|Redis|MongoDB|Kafka|AWS|Kubernetes|Docker|NGINX|GraphQL|REST APIs|HTML5|CSS3|Tailwind CSS|Socket\.io|Chart\.js)\b/gi) || [];
  
  if (matches.length > 0) {
    const canonicalSet = new Set<string>();
    for (const m of matches) {
      let canonical = m.trim();
      const lower = canonical.toLowerCase();
      if (lower === "react") canonical = "React.js";
      if (lower === "next") canonical = "Next.js";
      if (lower === "express") canonical = "Express.js";
      if (lower === "golang" || lower === "go") canonical = "Go";
      if (lower === "rails" || lower === "ruby") canonical = "Ruby on Rails";
      canonicalSet.add(canonical);
    }
    return Array.from(canonicalSet).join(" · ");
  }

  return "";
}

function normalizePdfText(value: unknown): string {
  return sanitizePdfText(value);
}

function categorizeSkills(skills: string[]): Record<string, string[]> {
  const categories: Record<string, string[]> = {
    "Frontend": [],
    "Backend": [],
    "Database": [],
    "Tools": []
  };
  
  const frontendKeywords = ["react", "vue", "angular", "html", "css", "next", "tailwind", "typescript", "javascript", "js", "ts", "redux", "jquery", "sass", "bootstrap", "flutter", "swiftui", "webpack"];
  const backendKeywords = ["node", "express", "python", "java", "go", "golang", "c++", "c#", "django", "ruby", "rails", "rust", "php", "nestjs", "graphql", "spring", "flask", "fastapi", "solidity", "jwt", "auth", "api", "rest"];
  const databaseKeywords = ["mongodb", "mongoose", "postgresql", "postgres", "mysql", "redis", "sqlite", "oracle", "mariadb", "cassandra", "firebase", "dynamodb", "neo4j", "prisma", "sequelize"];
  const toolsKeywords = ["git", "docker", "kubernetes", "aws", "gcp", "azure", "jenkins", "vite", "npm", "github", "gitlab", "jira", "postman", "linux", "nginx", "ci/cd", "terraform", "vscode", "vs code", "vercel", "render"];

  const other: string[] = [];

  for (const skill of skills) {
    const trimmed = skill.trim();
    if (!trimmed) continue;

    if (trimmed.includes(":")) {
      const parts = trimmed.split(":");
      const cat = parts[0].trim();
      const sks = parts[1].split(",").map(s => s.trim()).filter(Boolean);
      
      let matchedKey = Object.keys(categories).find(
        key => key.toLowerCase() === cat.toLowerCase()
      );
      if (matchedKey) {
        categories[matchedKey].push(...sks);
      } else {
        categories[cat] = sks;
      }
      continue;
    }

    const lower = trimmed.toLowerCase();
    if (frontendKeywords.some(kw => lower.includes(kw))) {
      categories.Frontend.push(trimmed);
    } else if (databaseKeywords.some(kw => lower.includes(kw))) {
      categories.Database.push(trimmed);
    } else if (backendKeywords.some(kw => lower.includes(kw))) {
      categories.Backend.push(trimmed);
    } else if (toolsKeywords.some(kw => lower.includes(kw))) {
      categories.Tools.push(trimmed);
    } else {
      other.push(trimmed);
    }
  }

  if (other.length > 0) {
    if (!categories.Tools) categories.Tools = [];
    categories.Tools.push(...other);
  }

  for (const key of Object.keys(categories)) {
    if (categories[key].length === 0) {
      delete categories[key];
    }
  }

  return categories;
}

const fallbackSummary = "";
const fallbackProjects: any[] = [];
const fallbackEducation: any[] = [];
const fallbackCertifications: string[] = [];

function cleanText(value: unknown): string {
  const text = stringify(value)
    .replace(/\b(undefined|null)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return text === "-" || text === "|" ? "" : text;
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const text = cleanText(value);
    if (text) return text;
  }
  return "";
}

function linkFromList(links: unknown, pattern: RegExp) {
  return toArray(links).map(cleanText).find((link) => pattern.test(link)) || "";
}

function normalizeTechStack(value: unknown) {
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean).join(", ");
  return cleanText(value);
}

function normalizeBullets(value: unknown): string[] {
  return toArray(value).map(cleanText).filter(Boolean);
}

function normalizeProject(item: unknown) {
  if (typeof item === "string") {
    const [namePart, techPart, ...rest] = item.split("|").map((part) => part.trim());
    return {
      name: cleanText(namePart || "Project"),
      techStack: cleanText(techPart),
      bullets: normalizeBullets(rest.join(" ") || item),
      liveUrl: "",
      githubUrl: ""
    };
  }
  const project = (item || {}) as Record<string, unknown>;
  const bullets = normalizeBullets(project.bullets || project.bulletPoints || project.keyFeatures || project.features);
  const description = firstText(project.description, project.summary, project.impact, project.details);
  return {
    name: firstText(project.name, project.projectName, project.title, "Project"),
    techStack: normalizeTechStack(project.techStack || project.technologies || project.tech || project.stack),
    bullets: bullets.length ? bullets : normalizeBullets(description),
    liveUrl: firstText(project.liveUrl, project.demoUrl, project.liveDemoLink, project.url),
    githubUrl: firstText(project.githubUrl, project.github, project.repoUrl, project.repositoryUrl, project.sourceUrl)
  };
}

function normalizeProjects(value: unknown) {
  const projects = toArray(value).map(normalizeProject).filter((project) => project.name || project.bullets.length);
  return projects.length ? projects : fallbackProjects;
}

function normalizeEducationItem(item: unknown) {
  if (typeof item === "string") {
    return { degree: cleanText(item), institution: "", duration: "", cgpa: "" };
  }
  const education = (item || {}) as Record<string, unknown>;
  return {
    degree: firstText(education.degree, education.course, education.qualification),
    institution: firstText(education.institution, education.college, education.school, education.university),
    duration: firstText(education.duration, education.years, education.graduationYear, education.year),
    cgpa: firstText(education.cgpa, education.gpa, education.marks)
  };
}

function normalizeEducation(value: unknown) {
  const education = toArray(value).map(normalizeEducationItem).filter((item) => item.degree || item.institution);
  return education.length ? education : fallbackEducation;
}

function normalizeExperienceItem(item: unknown) {
  if (typeof item === "string") {
    return { title: "", company: "", duration: "", location: "", bullets: normalizeBullets(item) };
  }
  const experience = (item || {}) as Record<string, unknown>;
  const bullets = normalizeBullets(experience.bullets || experience.bulletPoints || experience.achievements);
  const description = firstText(experience.description, experience.summary, experience.details);
  return {
    title: firstText(experience.role, experience.title, experience.position),
    company: firstText(experience.company, experience.employer, experience.organization),
    duration: firstText(experience.duration, experience.dates, experience.startDate && experience.endDate ? `${experience.startDate} - ${experience.endDate}` : experience.startDate),
    location: firstText(experience.location),
    bullets: bullets.length ? bullets : normalizeBullets(description)
  };
}

function normalizeExperience(value: unknown) {
  return toArray(value).map(normalizeExperienceItem).filter((item) => item.title || item.company || item.bullets.length);
}

function normalizeCertifications(value: unknown) {
  const certifications = toArray(value).map(cleanText).filter(Boolean);
  return certifications.length ? certifications : fallbackCertifications;
}

function normalizeResumeContent(resumeInput: any, overrideUserName?: string): WorldClassResume {
  const content = resumeInput?.content || {};
  const parsedData = resumeInput?.parsedData || {};
  const rawSkills = resumeInput?.skills || content?.skills || parsedData?.skills || resumeInput?.categorizedSkills || content?.categorizedSkills || parsedData?.categorizedSkills;

  let skillsObj: any = {};
  if (Array.isArray(rawSkills)) {
    const cats = categorizeSkills(rawSkills);
    skillsObj = {
      frontend: cats.Frontend || [],
      backend: cats.Backend || [],
      database: cats.Database || [],
      tools: cats.Tools || []
    };
  } else {
    skillsObj = {
      frontend: toArray(rawSkills?.frontend || rawSkills?.Frontend),
      backend: toArray(rawSkills?.backend || rawSkills?.Backend),
      database: toArray(rawSkills?.database || rawSkills?.Database),
      tools: toArray(rawSkills?.tools || rawSkills?.Tools)
    };
  }

  const projectsSource = (Array.isArray(resumeInput?.projects) && resumeInput.projects.length > 0)
    ? resumeInput.projects
    : ((Array.isArray(content?.projects) && content.projects.length > 0)
      ? content.projects
      : (Array.isArray(parsedData?.projects) ? parsedData.projects : []));

  // Normalize projects
  let projectsList = toArray(projectsSource).map((proj: any) => {
    const bullets = toArray(proj.bullets || proj.bulletPoints);
    return {
      name: cleanProjectName(firstText(proj.name, proj.title)),
      tech: cleanProjectTech(firstText(proj.tech, normalizeTechStack(proj.techStack), normalizeTechStack(proj.technologies))),
      bullets: (bullets.length ? bullets : [firstText(proj.description, proj.summary)]).map(cleanPdfString).filter(Boolean),
      live: cleanPdfString(firstText(proj.live, proj.liveUrl, proj.demoUrl)),
      github: cleanPdfString(firstText(proj.github, proj.githubUrl))
    };
  }).filter(p => p.name);

  if (projectsList.length === 0) {
    projectsList = fallbackProjects.map(proj => ({
      name: cleanProjectName(proj.name),
      tech: cleanProjectTech(proj.techStack),
      bullets: proj.bullets.map(cleanPdfString),
      live: cleanPdfString(proj.liveUrl),
      github: cleanPdfString(proj.githubUrl)
    }));
  }

  const experienceSource = (Array.isArray(resumeInput?.experience) && resumeInput.experience.length > 0)
    ? resumeInput.experience
    : ((Array.isArray(content?.experience) && content.experience.length > 0)
      ? content.experience
      : (Array.isArray(parsedData?.experience) ? parsedData.experience : []));

  // Normalize experience
  const experienceList = toArray(experienceSource).map((exp: any) => {
    const bullets = toArray(exp.bullets || exp.bulletPoints);
    return {
      title: cleanPdfString(firstText(exp.title, exp.role)),
      company: cleanPdfString(firstText(exp.company, exp.employer)),
      duration: cleanPdfString(firstText(exp.duration, exp.dates)),
      bullets: (bullets.length ? bullets : [firstText(exp.description, exp.summary)]).map(cleanPdfString)
    };
  }).filter(e => e.title || e.company);

  const educationSource = (Array.isArray(resumeInput?.education) && resumeInput.education.length > 0)
    ? resumeInput.education
    : ((Array.isArray(content?.education) && content.education.length > 0)
      ? content.education
      : (Array.isArray(parsedData?.education) ? parsedData.education : []));

  // Normalize education
  let educationList = toArray(educationSource).map((edu: any) => {
    return {
      degree: cleanPdfString(firstText(edu.degree, edu.course)),
      college: cleanPdfString(firstText(edu.college, edu.institution, edu.school)),
      year: cleanPdfString(firstText(edu.year, edu.duration, edu.dates)),
      cgpa: cleanPdfString(firstText(edu.cgpa, edu.gpa))
    };
  }).filter(edu => edu.degree || edu.college);

  // Deduplicate - if same degree appears twice, show once
  const seenDegrees = new Set<string>();
  educationList = educationList.filter(edu => {
    const key = (edu.degree || "").trim().toLowerCase();
    if (!key) return true;
    if (seenDegrees.has(key)) return false;
    seenDegrees.add(key);
    return true;
  });

  if (educationList.length === 0) {
    educationList = fallbackEducation.map(edu => ({
      degree: cleanPdfString(edu.degree),
      college: cleanPdfString(edu.institution),
      year: cleanPdfString(edu.duration),
      cgpa: cleanPdfString(edu.cgpa || "")
    }));
  }

  const certsAndAchsRaw = [
    ...(Array.isArray(resumeInput?.certifications) ? resumeInput.certifications : []),
    ...(Array.isArray(content?.certifications) ? content.certifications : []),
    ...(Array.isArray(parsedData?.certifications) ? parsedData.certifications : []),
    ...(Array.isArray(resumeInput?.achievements) ? resumeInput.achievements : []),
    ...(Array.isArray(content?.achievements) ? content.achievements : []),
    ...(Array.isArray(parsedData?.achievements) ? parsedData.achievements : [])
  ];

  let certificationsList = Array.from(new Set(certsAndAchsRaw.map(cleanPdfString).filter(Boolean)));
  if (certificationsList.length === 0) {
    certificationsList = fallbackCertifications.map(cleanPdfString);
  }

  // Clean skillsObj arrays
  const cleanedSkills = {
    frontend: toArray(skillsObj?.frontend).map(cleanPdfString),
    backend: toArray(skillsObj?.backend).map(cleanPdfString),
    database: toArray(skillsObj?.database).map(cleanPdfString),
    tools: toArray(skillsObj?.tools).map(cleanPdfString)
  };

  const nameVal = firstText(resumeInput?.name, content?.name, parsedData?.name, resumeInput?.generatedResume?.name);
  const titleVal = firstText(resumeInput?.title, content?.title, parsedData?.title, resumeInput?.headline);
  const contactObj = resumeInput?.contact || content?.contact || parsedData?.contact || {};
  const emailVal = firstText(contactObj?.email, resumeInput?.email, content?.email, parsedData?.email);
  const phoneVal = firstText(contactObj?.phone, resumeInput?.phone, content?.phone, parsedData?.phone);
  const githubVal = firstText(contactObj?.github, resumeInput?.github, content?.github, parsedData?.github, resumeInput?.githubUrl);
  const linkedinVal = firstText(contactObj?.linkedin, resumeInput?.linkedin, content?.linkedin, parsedData?.linkedin, resumeInput?.linkedinUrl);
  const locationVal = firstText(contactObj?.location, resumeInput?.location, content?.location, parsedData?.location);
  const summaryVal = firstText(resumeInput?.summary, content?.summary, parsedData?.summary, fallbackSummary);
  const userFullNameVal = firstText(overrideUserName, resumeInput?.userFullName, content?.userFullName, parsedData?.userFullName, resumeInput?.fullName);

  const candidateName = resolveCandidateRealName(
    nameVal,
    userFullNameVal,
    emailVal
  );

  return {
    name: candidateName,
    title: cleanPdfString(titleVal || ""),
    contact: {
      email: cleanPdfString(emailVal),
      phone: cleanPdfString(phoneVal),
      github: cleanPdfString(githubVal),
      linkedin: cleanPdfString(linkedinVal),
      location: cleanPdfString(locationVal)
    },
    summary: cleanPdfString(summaryVal),
    skills: cleanedSkills,
    projects: projectsList,
    experience: experienceList,
    education: educationList,
    certifications: certificationsList
  };
}

interface WorldClassResume {
  name: string;
  title: string;
  contact: {
    email: string;
    phone: string;
    github?: string;
    linkedin?: string;
    location?: string;
  };
  summary: string;
  skills: {
    frontend?: string[];
    backend?: string[];
    database?: string[];
    tools?: string[];
  };
  projects?: {
    name: string;
    tech?: string;
    bullets?: string[];
    live?: string;
    github?: string;
  }[];
  experience?: {
    title: string;
    company: string;
    duration: string;
    bullets?: string[];
  }[];
  education?: {
    degree: string;
    college: string;
    year: string;
    cgpa?: string;
  }[];
  certifications?: string[];
}

export function generateCompletePdf(data: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const NAVY = '#1a1a2e';
      const DARK = '#2d3748';
      const GRAY = '#718096';
      const BLACK = '#1a202c';
      const BLUE = '#2b6cb0';

      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 30, bottom: 30, left: 40, right: 40 },
        bufferPages: true
      });
      brandPdfDocument(doc, data?.name ? `${data.name} - Resume` : "Resume", data?.name);

      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", (err) => reject(err));

      let y = 30;
      const pageWidth = 515; // A4 width (595.28) minus margins (40 left + 40 right)

      // HEADER
      const headerName = resolveCandidateRealName(data.name, data.userFullName, data.contact?.email || data.email);
      doc.fontSize(20).font('Helvetica-Bold').fillColor(NAVY)
         .text(headerName, 40, y, { align: 'center', width: pageWidth });
      y = doc.y + 2;

      if (cleanPdfString(data.title)) {
        doc.fontSize(10).font('Helvetica').fillColor(GRAY)
           .text(cleanPdfString(data.title), 40, y, { align: 'center', width: pageWidth });
        y = doc.y + 3;
      }

      const contacts = [
        data.contact?.email || data.email,
        (data.contact?.phone || data.phone) ? ((data.contact?.phone || data.phone).startsWith('+91') ? (data.contact?.phone || data.phone) : '+91 ' + (data.contact?.phone || data.phone)) : null,
        (data.contact?.github || data.github) ? 'github.com/' + String(data.contact?.github || data.github).replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^github\.com\//i, '') : null,
        (data.contact?.linkedin || data.linkedin) ? 'linkedin.com/in/' + String(data.contact?.linkedin || data.linkedin).replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//i, '').replace(/^linkedin\.com\/in\//i, '') : null,
        (data.contact?.portfolio || data.portfolio) ? String(data.contact?.portfolio || data.portfolio).replace(/^https?:\/\//i, '').replace(/^http:\/\//i, '') : null,
        data.contact?.location || data.location
      ].filter(Boolean).map(cleanPdfString).join(' | ');

      doc.fontSize(8.5).font('Helvetica').fillColor(BLACK)
         .text(contacts, 40, y, { align: 'center', width: pageWidth });
      y = doc.y + 4;

      doc.moveTo(40, y).lineTo(555, y).strokeColor(NAVY).lineWidth(1.5).stroke();
      y += 6;

      function section(title: string) {
        y += 5;
        doc.fontSize(10).font('Helvetica-Bold').fillColor(NAVY).text(title.toUpperCase(), 40, y, { width: pageWidth });
        y = doc.y + 1;
        doc.moveTo(40, y).lineTo(555, y).strokeColor(NAVY).lineWidth(0.5).stroke();
        y += 3;
      }

      function bullet(text: string, indent = 50) {
        doc.fontSize(8.5).font('Helvetica').fillColor(BLACK)
           .text('•  ' + cleanPdfString(text), indent, y, { width: pageWidth - (indent - 40) });
        y = doc.y + 1;
      }

      function bodyText(text: string) {
        doc.fontSize(8.5).font('Helvetica').fillColor(BLACK)
           .text(cleanPdfString(text), 40, y, { width: pageWidth });
        y = doc.y + 1;
      }

      if (data.summary) {
        section('Professional Summary');
        bodyText(data.summary);
        y += 2;
      }

      const skillsObj = data.skills || {};
      const hasSkills = Array.isArray(skillsObj) ? skillsObj.length > 0 : (
        skillsObj.frontend?.length || skillsObj.backend?.length || skillsObj.database?.length || skillsObj.cloud?.length || skillsObj.tools?.length
      );

      if (hasSkills) {
        section('Technical Skills');
        if (Array.isArray(skillsObj)) {
          bodyText(skillsObj.map(cleanPdfString).join(', '));
        } else {
          const skillRows = [
            { label: 'Frontend', items: skillsObj.frontend },
            { label: 'Backend', items: skillsObj.backend },
            { label: 'Database', items: skillsObj.database },
            { label: 'Cloud/DevOps', items: skillsObj.cloud },
            { label: 'Tools', items: skillsObj.tools }
          ].filter(r => r.items?.length);

          skillRows.forEach(row => {
            doc.fontSize(8.5).font('Helvetica-Bold').fillColor(DARK).text(row.label + ': ', 40, y, { continued: true, width: 70 });
            doc.font('Helvetica').fillColor(BLACK).text(row.items!.map(cleanPdfString).join(', '), { width: pageWidth - 70 });
            y = doc.y + 1;
          });
        }
        y += 2;
      }

      if (data.projects?.length) {
        section('Projects');
        data.projects.forEach((project: any) => {
          const pName = cleanProjectName(project.name);
          const pTech = cleanProjectTech(project.tech);

          doc.fontSize(9).font('Helvetica-Bold').fillColor(DARK).text(pName, 40, y, { continued: !!pTech });
          if (pTech) {
            doc.font('Helvetica').fillColor(GRAY).text(' | ' + pTech);
          }
          y = doc.y + 1;
          project.bullets?.forEach((b: string) => bullet(b));
          if (project.live || project.github) {
            const links = [
              project.live ? 'Live: ' + cleanPdfString(project.live) : null,
              project.github ? 'GitHub: ' + cleanPdfString(project.github) : null
            ].filter(Boolean).join('  |  ');
            doc.fontSize(8).font('Helvetica').fillColor(BLUE).text(links, 50, y, { width: pageWidth });
            y = doc.y;
          }
          y += 3;
        });
      }

      if (data.experience?.length) {
        section('Experience');
        data.experience.forEach((exp: any) => {
          doc.fontSize(9).font('Helvetica-Bold').fillColor(DARK).text((exp.role || exp.title) + ' | ' + exp.company, 40, y, { width: pageWidth });
          y = doc.y;
          doc.fontSize(8.5).font('Helvetica').fillColor(GRAY).text(exp.duration + (exp.location ? ' | ' + exp.location : ''), 40, y, { width: pageWidth });
          y = doc.y + 2;
          exp.bullets?.forEach((b: string) => bullet(b));
          y += 2;
        });
      }

      if (data.education?.length) {
        section('Education');
        data.education.forEach((edu: any) => {
          doc.fontSize(9).font('Helvetica-Bold').fillColor(DARK).text(edu.degree, 40, y, { width: pageWidth });
          y = doc.y;
          const eduDetail = [
            edu.college || edu.institution,
            edu.year,
            edu.cgpa ? 'CGPA: ' + edu.cgpa : null,
            edu.board ? edu.board : null
          ].filter(Boolean).join(' | ');
          doc.fontSize(8.5).font('Helvetica').fillColor(BLACK).text(eduDetail, 40, y, { width: pageWidth });
          y = doc.y + 3;
        });
      }

      if (data.certifications?.length) {
        section('Certifications');
        data.certifications.forEach((c: any) => bullet(typeof c === 'string' ? c : (c.full || c.name)));
        y += 2;
      }

      if (data.achievements?.length) {
        section('Achievements');
        data.achievements.forEach((a: string) => bullet(a));
        y += 2;
      }

      if (data.softSkills?.length) {
        section('Soft Skills');
        bodyText(Array.isArray(data.softSkills) ? data.softSkills.join(' | ') : String(data.softSkills));
        y += 2;
      }

      if (data.languages?.length) {
        section('Languages');
        bodyText(Array.isArray(data.languages) ? data.languages.join(' | ') : String(data.languages));
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function buildBeautifulResumePdfBuffer(userId: string, content: any): Promise<Buffer> {
  const data = normalizeResumeContent(content);
  return generateCompletePdf(data);
}

function generateResumePdf(data: WorldClassResume): Promise<Buffer> {
  return generateCompletePdf(data);
}

async function buildLegacyBeautifulResumePdfBuffer(userId: string, content: any): Promise<Buffer> {
  const user = await findRecordById("users", userId);
  const profile = await findOneRecord("profiles", { userId });

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "LETTER",
        margins: { top: 40, bottom: 40, left: 40, right: 40 },
        bufferPages: true
      });
      brandPdfDocument(doc);

      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));

      const name = user?.fullName || "Candidate";
      const role = profile?.currentRole || (profile?.targetRoles && profile.targetRoles[0]) || "Full-Stack Developer";
      const email = user?.email || "";
      const phone = user?.phone || "";
      const github = profile?.githubUrl || "";
      const linkedin = profile?.linkedinUrl || "";

      doc.font("Helvetica-Bold")
         .fontSize(20)
         .fillColor("#1a1a2e")
         .text(name, { align: "center" });

      if (role) {
        doc.font("Helvetica-Bold")
           .fontSize(11)
           .fillColor("#555555")
           .text(role, { align: "center" })
           .moveDown(0.2);
      }

      const contactParts = [
        email,
        phone,
        github ? github.replace(/^https?:\/\/(www\.)?/, "") : "",
        linkedin ? linkedin.replace(/^https?:\/\/(www\.)?/, "") : ""
      ].filter(Boolean);

      doc.font("Helvetica")
         .fontSize(9.5)
         .fillColor("#222222")
         .text(contactParts.join("  |  "), { align: "center" });

      doc.moveDown(0.6);

      const renderSectionHeader = (title: string) => {
        doc.moveDown(0.8);
        const y = doc.y;
        
        doc.font("Helvetica-Bold")
           .fontSize(12)
           .fillColor("#1a1a2e")
           .text(title, 40, y);

        doc.strokeColor("#1a1a2e")
           .lineWidth(0.75)
           .moveTo(40, y + 14)
           .lineTo(572, y + 14)
           .stroke();

        doc.moveDown(0.6);
      };

      const renderBullets = (bullets: any) => {
        const bulletList = toArray(bullets);
        for (const bullet of bulletList) {
          const bulletStr = sanitizePdfText(bullet);
          if (!bulletStr) continue;
          
          const currentY = doc.y;
          doc.font("Helvetica")
             .fontSize(9.5)
             .fillColor("#222222")
             .text("-", 52, currentY);
          
          doc.text(bulletStr, 62, currentY, {
            width: 510,
            align: "justify",
            lineGap: 1.5
          });
          doc.moveDown(0.25);
        }
      };

      const summaryText = content?.summary || "";
      if (summaryText) {
        renderSectionHeader("Professional Summary");
        doc.font("Helvetica")
           .fontSize(9.5)
           .fillColor("#222222")
           .text(summaryText, 40, doc.y, {
             width: 532,
             align: "justify",
             lineGap: 2
           });
      }

      const skillsList = toArray(content?.skills);
      if (skillsList.length > 0) {
        renderSectionHeader("Technical Skills");
        const categories = categorizeSkills(skillsList as string[]);
        for (const [category, skills] of Object.entries(categories)) {
          if (skills.length === 0) continue;
          
          const currentY = doc.y;
          doc.font("Helvetica-Bold")
             .fontSize(9.5)
             .fillColor("#1a1a2e")
             .text(`${category}: `, 40, currentY, { continued: true });
             
          doc.font("Helvetica")
             .fillColor("#222222")
             .text(skills.join(", "), {
               width: 532,
               lineGap: 1.5
             });
          doc.moveDown(0.2);
        }
      }

      const projectsList = toArray(content?.projects);
      if (projectsList.length > 0) {
        renderSectionHeader("Projects");
        for (let i = 0; i < projectsList.length; i++) {
          const p = projectsList[i] as any;
          if (!p) continue;
          
          if (i > 0) doc.moveDown(0.4);

          const name = p.name || p.projectName || p.title || "Project";
          const tech = p.technologies || p.techStack || p.tech || "";
          const rawBulletsList = (Array.isArray(p.bullets) && p.bullets.length > 0)
            ? p.bullets
            : (p.bulletPoints || [p.description].filter(Boolean));
          const bullets = toArray(rawBulletsList).filter((b: any) => {
            const str = String(b || "").trim();
            return str.length > 5 && str.toLowerCase() !== name.toLowerCase();
          });
          
          const currentY = doc.y;
          doc.font("Helvetica-Bold")
             .fontSize(10.5)
             .fillColor("#1a1a2e")
             .text(name, 40, currentY, { continued: true });

          if (tech) {
            doc.font("Helvetica-Oblique")
               .fontSize(9.5)
               .fillColor("#555555")
               .text(`  (${tech})`, { continued: false });
          } else {
            doc.text("", { continued: false });
          }
          
          doc.moveDown(0.2);
          renderBullets(bullets);
        }
      }

      const experienceList = toArray(content?.experience);
      if (experienceList.length > 0) {
        renderSectionHeader("Experience");
        for (let i = 0; i < experienceList.length; i++) {
          const exp = experienceList[i] as any;
          if (!exp) continue;
          
          if (i > 0) doc.moveDown(0.4);

          const company = exp.company || exp.employer || exp.organization || "";
          const role = exp.role || exp.title || exp.position || "";
          const duration = exp.duration || exp.dates || (exp.startDate && exp.endDate ? `${exp.startDate} - ${exp.endDate}` : exp.startDate || "");
          const location = exp.location || "";
          const bullets = exp.bullets || exp.bulletPoints || exp.description || exp.details || [];

          const currentY = doc.y;
          doc.font("Helvetica-Bold")
             .fontSize(10.5)
             .fillColor("#1a1a2e")
             .text(`${role} at ${company}`, 40, currentY);
             
          if (duration || location) {
            const locDur = [duration, location].filter(Boolean).join(" | ");
            doc.font("Helvetica-Oblique")
               .fontSize(9.5)
               .fillColor("#555555")
               .text(locDur, 40, currentY, {
                 align: "right",
                 width: 532
               });
          }
          
          doc.moveDown(0.2);
          renderBullets(bullets);
        }
      }

      const educationList = toArray(content?.education);
      if (educationList.length > 0) {
        renderSectionHeader("Education");
        for (let i = 0; i < educationList.length; i++) {
          const edu = educationList[i] as any;
          if (!edu) continue;
          
          if (i > 0) doc.moveDown(0.4);

          const institution = edu.institution || edu.college || edu.school || edu.university || "";
          const degree = edu.degree || "";
          const field = edu.field || edu.major || edu.specialization || "";
          const duration = edu.duration || edu.graduationYear || edu.year || "";
          const cgpa = edu.cgpa || edu.gpa || edu.marks || "";

          const currentY = doc.y;
          doc.font("Helvetica-Bold")
             .fontSize(10.5)
             .fillColor("#1a1a2e")
             .text(`${degree}${field ? ` in ${field}` : ""}`, 40, currentY, { continued: true });
             
          doc.font("Helvetica-Oblique")
             .fillColor("#555555")
             .text(` - ${institution}`, { continued: false });

          if (duration || cgpa) {
            const rightText = [duration, cgpa ? `CGPA: ${cgpa}` : ""].filter(Boolean).join("  |  ");
            doc.font("Helvetica")
               .fontSize(9.5)
               .fillColor("#555555")
               .text(rightText, 40, currentY, {
                 align: "right",
                 width: 532
               });
          }
          doc.moveDown(0.25);
        }
      }

      const certificationsList = toArray(content?.certifications);
      if (certificationsList.length > 0) {
        renderSectionHeader("Certifications");
        renderBullets(certificationsList);
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export function buildGenericPdfBuffer(title: string, sections: PdfSection[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "LETTER",
        margins: { top: 50, bottom: 50, left: 50, right: 50 }
      });
      brandPdfDocument(doc, title);
      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));

      doc.font("Helvetica-Bold")
         .fontSize(18)
         .fillColor("#1a1a2e")
         .text(title, { align: "center" });

      doc.font("Helvetica-Oblique")
         .fontSize(9)
         .fillColor("#666666")
         .text(`Generated at ${new Date().toISOString()}`, { align: "center" })
         .moveDown(1.5);

      for (const section of sections) {
        const heading = section.heading.trim();
        if (!heading) continue;

        doc.font("Helvetica-Bold")
           .fontSize(12)
           .fillColor("#1a1a2e")
           .text(heading.toUpperCase());

        const y = doc.y;
        doc.strokeColor("#cccccc")
           .lineWidth(0.5)
           .moveTo(50, y + 2)
           .lineTo(562, y + 2)
           .stroke();

        doc.moveDown(0.6);

        const sectionLines = section.lines.flatMap((line) => toArray(line)).map(normalizePdfText).filter(Boolean);
        if (sectionLines.length === 0) {
          doc.font("Helvetica-Oblique")
             .fontSize(10)
             .fillColor("#777777")
             .text("No saved content yet.");
          doc.moveDown(0.8);
          continue;
        }

        for (const line of sectionLines) {
          if (line.startsWith("- ") || line.startsWith("* ")) {
            const bulletText = line.slice(2).trim();
            const currentY = doc.y;
            doc.font("Helvetica")
               .fontSize(10)
               .fillColor("#222222")
               .text("•", 60, currentY);
            doc.text(bulletText, 70, currentY, { width: 492, align: "justify", lineGap: 2 });
          } else {
            doc.font("Helvetica")
               .fontSize(10)
               .fillColor("#222222")
               .text(line, { width: 512, align: "justify", lineGap: 2 });
          }
          doc.moveDown(0.4);
        }
        doc.moveDown(0.8);
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function resumeSections(source: any, sourceLabel: string): PdfSection[] {
  const content = source.content || source.parsedData || {};
  return [
    { heading: "Summary", lines: [content.summary || source.rawText?.slice(0, 800) || "No summary saved."] },
    { heading: "Skills", lines: toArray(content.skills) },
    { heading: "Projects", lines: toArray(content.projects) },
    { heading: "Experience", lines: toArray(content.experience) },
    { heading: "Education", lines: toArray(content.education) },
    { heading: "Certifications", lines: toArray(content.certifications) },
    { heading: "Export Notes", lines: [`Source: ${sourceLabel}`, `ATS score: ${source.atsScore || "not scored"}`] }
  ];
}

function tailoredSections(tailored: any, version: any): PdfSection[] {
  return [
    { heading: "Updated Summary", lines: [tailored.updatedSummary || version?.content?.summary] },
    { heading: "Updated Skills", lines: toArray(tailored.updatedSkills || version?.content?.skills) },
    { heading: "Improved Projects", lines: toArray(tailored.improvedProjects || version?.content?.projects) },
    { heading: "Added Keywords", lines: toArray(tailored.addedKeywords) },
    { heading: "Changed Sections", lines: toArray(tailored.changedSections) },
    { heading: "ATS Movement", lines: [`Before: ${tailored.beforeAtsScore || 0}`, `After: ${tailored.afterAtsScore || version?.atsScore || 0}`] }
  ];
}

function applicationKitSections(kit: any): PdfSection[] {
  return [
    { heading: "Cover Letter", lines: [kit.coverLetter] },
    { heading: "HR Email", lines: [kit.hrEmail] },
    { heading: "LinkedIn Message", lines: [kit.linkedinMessage] },
    { heading: "WhatsApp Message", lines: [kit.whatsappMessage] },
    { heading: "Referral Message", lines: [kit.referralMessage] },
    { heading: "Salary Answer", lines: [kit.salaryAnswer] },
    { heading: "Why Hire You", lines: [kit.whyHireYouAnswer] },
    { heading: "Tell Me About Yourself", lines: [kit.tellMeAboutYourselfAnswer] },
    { heading: "Interview Prep Plan", lines: toArray(kit.interviewPrepPlan) }
  ];
}

function portfolioSections(portfolio: any): PdfSection[] {
  const sections = portfolio.sections || {};
  const privacyNotes = [
    sections.showEmail ? "Contact email included by portfolio privacy settings." : "Contact email hidden by portfolio privacy settings.",
    sections.showResume ? "Resume URL included by portfolio privacy settings." : "Resume URL hidden by portfolio privacy settings."
  ];
  return [
    { heading: "Hero", lines: [portfolio.hero || portfolio.headline || portfolio.slug] },
    { heading: "About", lines: [portfolio.about] },
    { heading: "Skills", lines: sections.showSkills === false ? ["Hidden by portfolio privacy settings."] : toArray(portfolio.skills) },
    { heading: "Projects", lines: sections.showProjects === false ? ["Hidden by portfolio privacy settings."] : toArray(portfolio.projects) },
    { heading: "Resume", lines: sections.showResume ? [portfolio.resumeUrl] : ["Hidden by portfolio privacy settings."] },
    { heading: "Contact", lines: sections.showEmail ? [portfolio.contactEmail] : ["Hidden by portfolio privacy settings."] },
    { heading: "Privacy Notes", lines: privacyNotes }
  ];
}

function interviewPrepSections(interview: any): PdfSection[] {
  return [
    { heading: "Round", lines: [`${interview.roundType || "Interview"} round ${interview.roundNumber || 1}`, `Mode: ${interview.mode || "not set"}`] },
    { heading: "Scheduled Details", lines: [`Scheduled at: ${interview.scheduledAt || "not scheduled"}`, `Interviewer: ${interview.interviewerName || "not saved"}`] },
    { heading: "Expected Topics", lines: toArray(interview.topicsExpected) },
    { heading: "Questions Asked", lines: toArray(interview.questionsAsked) },
    { heading: "User Answers", lines: toArray(interview.userAnswers) },
    { heading: "Feedback", lines: [interview.feedback || "No feedback saved yet."] },
    { heading: "Next Steps", lines: toArray(interview.nextSteps) },
    { heading: "Prep Checklist", lines: ["Review role requirements.", "Prepare one project story with metrics.", "Practice concise STAR answers.", "Prepare questions for the interviewer."] }
  ];
}

export async function resolvePdfExportUrl(exportDoc: any) {
  if (!exportDoc) return exportDoc;
  const doc = exportDoc.toObject ? exportDoc.toObject() : exportDoc;
  let key = doc.fileUrl;
  if (key.startsWith("/uploads/")) {
    key = key.replace("/uploads/", "");
  }
  doc.fileUrl = await getSignedUrl(key, String(doc.userId));
  return doc;
}

async function writePdfExport(userId: string, sourceType: PdfExportType, sourceId: string, title: string, sections: PdfSection[], metadata: Record<string, unknown> = {}, privacyNotes: string[] = []) {
  const buffer = await buildGenericPdfBuffer(title, sections);
  const shortHash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 12);
  const fileName = `${Date.now()}-${safeSegment(sourceType)}-${safeSegment(sourceId).slice(-16)}-${shortHash}.pdf`;
  const fileKey = `exports/${fileName}`;

  await uploadFile(fileKey, buffer, "application/pdf");

  return createRecord("pdfExports", {
    userId,
    sourceType,
    sourceId,
    title,
    fileName,
    fileUrl: fileKey,
    mimeType: "application/pdf",
    byteSize: buffer.byteLength,
    status: "ready",
    renderer,
    storage: getProvider(),
    metadata: { ...metadata, checksumSha256: shortHash },
    privacy: {
      ownerVerified: true,
      redactedFields: [],
      notes: [`Generated file is stored via ${getProvider()} storage provider.`, ...privacyNotes]
    }
  }).then(resolvePdfExportUrl);
}

async function writeProfessionalResumePdfExport(userId: string, sourceId: string, title: string, content: any, metadata: Record<string, unknown> = {}) {
  const buffer = await buildBeautifulResumePdfBuffer(userId, content);
  const shortHash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 12);
  const safeName = (content?.name || "Candidate").replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `Resume_${safeName}.pdf`;
  const fileKey = `exports/${userId}/${shortHash}/${fileName}`;

  await uploadFile(fileKey, buffer, "application/pdf");

  return createRecord("pdfExports", {
    userId,
    sourceType: "resume",
    sourceId,
    title,
    fileName,
    fileUrl: fileKey,
    mimeType: "application/pdf",
    byteSize: buffer.byteLength,
    status: "ready",
    renderer,
    storage: getProvider(),
    metadata: { ...metadata, checksumSha256: shortHash, template: "one-page-professional-resume" },
    privacy: {
      ownerVerified: true,
      redactedFields: [],
      notes: ["Generated with the AI Job Copilot one-page professional resume template."]
    }
  }).then(resolvePdfExportUrl);
}

export async function listPdfExports(userId: string) {
  const list = await findRecords("pdfExports", { userId }, { sort: { createdAt: -1 }, limit: 50 });
  return Promise.all(list.map((item) => resolvePdfExportUrl(item)));
}

export async function getPdfExport(userId: string, id: string) {
  const exportDoc = assertOwned(await findRecordById("pdfExports", id), userId, "PDF export");
  return resolvePdfExportUrl(exportDoc);
}

export async function exportResumePdf(userId: string, id: string) {
  const version = await findRecordById("resumeVersions", id);
  if (version && normalizeId(version.userId) === normalizeId(userId)) {
    return writeProfessionalResumePdfExport(userId, id, version.title || "Resume version export", normalizeResumeContent(version), { resumeVersionId: id });
  }
  const resume = assertOwned(await findRecordById("resumes", id), userId, "Resume");
  return writeProfessionalResumePdfExport(userId, id, resume.fileName || "Base resume export", normalizeResumeContent(resume), { resumeId: id });
}

export async function exportTailoredResumePdf(userId: string, id: string) {
  const tailored = assertOwned(await findRecordById("tailoredResumes", id), userId, "Tailored resume");
  const version = tailored.resumeVersionId ? await findRecordById("resumeVersions", normalizeId(tailored.resumeVersionId)) : null;
  return writePdfExport(userId, "tailored-resume", id, version?.title || "Tailored resume export", tailoredSections(tailored, version), {
    tailoredResumeId: id,
    resumeVersionId: tailored.resumeVersionId,
    jobId: tailored.jobId
  });
}

export async function exportApplicationKitPdf(userId: string, id: string) {
  const kit = assertOwned(await findRecordById("applicationKits", id), userId, "Application kit");
  return writePdfExport(userId, "application-kit", id, "Application kit export", applicationKitSections(kit), {
    applicationKitId: id,
    jobId: kit.jobId,
    resumeVersionId: kit.resumeVersionId
  });
}

export async function exportPortfolioPdf(userId: string, id: string) {
  const portfolio = assertOwned(await findRecordById("portfolios", id), userId, "Portfolio");
  return writePdfExport(userId, "portfolio", id, portfolio.hero || portfolio.slug || "Portfolio export", portfolioSections(portfolio), {
    portfolioId: id,
    slug: portfolio.slug,
    isPublished: Boolean(portfolio.isPublished)
  }, ["Portfolio section visibility settings were applied to this export."]);
}

export async function exportInterviewPrepPdf(userId: string, id: string) {
  const interview = assertOwned(await findRecordById("interviews", id), userId, "Interview");
  return writePdfExport(userId, "interview-prep", id, `${interview.roundType || "Interview"} prep export`, interviewPrepSections(interview), {
    interviewId: id,
    applicationId: interview.applicationId
  });
}

export async function exportResumePdfDirect(userId: string, id: string | null) {
  let targetId = id;

  if (!targetId) {
    const latestResume = await findRecords("resumes", { userId }, { sort: { createdAt: -1 }, limit: 1 });
    if (latestResume && latestResume.length > 0) {
      targetId = normalizeId(latestResume[0]);
    }
  }

  if (!targetId) {
    throw new ApiError(404, "No resumes found to export");
  }

  return generatePdfFromResumeId(userId, targetId);
}

export async function generatePdfFromResumeId(userId: string, targetId: string): Promise<{ buffer: Buffer; fileName: string }> {
  const user = await findRecordById("users", userId);
  const userFullName = user?.fullName;

  let content: WorldClassResume;
  if (targetId.startsWith("tailored_")) {
    const tailored = assertOwned(await findRecordById("tailoredResumes", targetId), userId, "Tailored resume");
    const version = tailored.resumeVersionId ? await findRecordById("resumeVersions", normalizeId(tailored.resumeVersionId)) : null;
    content = normalizeResumeContent({
      name: userFullName || version?.content?.name,
      summary: tailored.updatedSummary || version?.content?.summary,
      skills: tailored.updatedSkills || version?.content?.skills,
      projects: tailored.improvedProjects || version?.content?.projects,
      experience: version?.content?.experience,
      education: version?.content?.education,
      certifications: version?.content?.certifications
    }, userFullName);
  } else {
    const version = await findRecordById("resumeVersions", targetId);
    if (version && normalizeId(version.userId) === normalizeId(userId)) {
      content = normalizeResumeContent(version, userFullName);
    } else {
      const resume = assertOwned(await findRecordById("resumes", targetId), userId, "Resume");
      content = normalizeResumeContent(resume, userFullName);
    }
  }

  content.name = resolveCandidateRealName(content.name, userFullName, user?.email);

  let buffer: Buffer;
  try {
    buffer = await buildBeautifulResumePdfBuffer(userId, content);
  } catch (err) {
    console.error("buildBeautifulResumePdfBuffer failed, falling back to buildGenericPdfBuffer:", err);
    const sections: PdfSection[] = [
      { heading: "Summary", lines: [content?.summary || ""] },
      { heading: "Technical Skills", lines: [Array.isArray(content?.skills) ? content.skills.join(", ") : ""] },
      { heading: "Projects", lines: (content?.projects || []).map((p: any) => `${p.name || "Project"}: ${Array.isArray(p.bullets) ? p.bullets.join(" ") : p.description || ""}`) }
    ];
    buffer = await buildGenericPdfBuffer(`${content?.name || "Resume"} - ${content?.title || "Full Stack Developer"}`, sections);
  }

  const profile = await findOneRecord("profiles", { userId });
  const role = profile?.currentRole || (profile?.targetRoles && profile.targetRoles[0]) || "FullStackDeveloper";
  const cleanName = sanitizePdfText(user?.fullName || content?.name || "Candidate").replace(/[^a-zA-Z0-9_-]/g, "_");
  const cleanRole = role.replace(/\s+/g, "");
  
  const fileName = `Resume_${cleanName}.pdf`;
  const shortHash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 12);
  const fileKey = `exports/${userId}/${shortHash}/${fileName}`;

  try {
    await uploadFile(fileKey, buffer, "application/pdf");
    await createRecord("pdfExports", {
      userId,
      sourceType: "resume",
      sourceId: targetId,
      title: "Resume Export",
      fileName,
      fileUrl: fileKey,
      mimeType: "application/pdf",
      byteSize: buffer.byteLength,
      status: "ready",
      renderer,
      storage: getProvider(),
      metadata: { resumeId: targetId, checksumSha256: shortHash },
      privacy: {
        ownerVerified: true,
        redactedFields: [],
        notes: ["Generated with the AI Job Copilot professional resume template."]
      }
    });
  } catch (err) {
    console.warn("Non-fatal storage upload warning during PDF export:", err);
  }

  return { buffer, fileName };
}

export interface TailoredResumeData {
  fullName: string;
  email: string;
  phone: string;
  githubUrl: string;
  summary: string;
  experienceBullets: string[];
  skills: string[];
}

export async function generateAtsCompliantPdfResume(
  data: TailoredResumeData
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 50, bottom: 50, left: 50, right: 50 },
    });
    brandPdfDocument(doc, data.fullName ? `${data.fullName} - Resume` : "Resume", data.fullName);

    const buffers: Buffer[] = [];
    const stream = new Writable({
      write(chunk, encoding, callback) {
        buffers.push(Buffer.from(chunk));
        callback();
      },
    });

    doc.pipe(stream);

    stream.on("finish", () => {
      resolve(Buffer.concat(buffers));
    });

    stream.on("error", (err) => {
      reject(err);
    });

    // --- Header Section ---
    doc.fontSize(20).font("Helvetica-Bold").text(data.fullName || "Candidate", { align: "center" });
    doc.moveDown(0.3);
    doc.fontSize(10).font("Helvetica").text(
      `Email: ${data.email || ""} | Phone: ${data.phone || ""} | GitHub: ${data.githubUrl || ""}`,
      { align: "center" }
    );
    doc.moveDown(1);

    // --- Professional Summary ---
    doc.fontSize(14).font("Helvetica-Bold").text("PROFESSIONAL SUMMARY");
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.5);
    doc.fontSize(10).font("Helvetica").text(data.summary || "", { align: "justify" });
    doc.moveDown(1);

    // --- Key Technical Skills ---
    doc.fontSize(14).font("Helvetica-Bold").text("TECHNICAL SKILLS");
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.5);
    const skillsList = Array.isArray(data.skills) ? data.skills.join(", ") : String(data.skills || "");
    doc.fontSize(10).font("Helvetica").text(skillsList);
    doc.moveDown(1);

    // --- Tailored Experience Bullets ---
    doc.fontSize(14).font("Helvetica-Bold").text("EXPERIENCE & PROJECTS");
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.5);

    const bullets = Array.isArray(data.experienceBullets) ? data.experienceBullets : [];
    bullets.forEach((bullet) => {
      doc.fontSize(10).font("Helvetica").text(`• ${bullet}`, {
        align: "left",
        paragraphGap: 5,
      });
    });

    doc.end();
  });
}
