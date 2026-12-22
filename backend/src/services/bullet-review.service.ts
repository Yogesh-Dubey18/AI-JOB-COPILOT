/**
 * Deterministic, per-bullet resume feedback. Every finding is derived from the bullet's own text:
 * nothing is rewritten or invented, the candidate decides what is true.
 */
export type BulletIssue = { code: "weak-opener" | "no-action-verb" | "no-number" | "too-long" | "too-short" | "first-person" | "buzzword"; message: string };
export type BulletReview = { section: "experience" | "projects"; entryIndex: number; bulletIndex: number; entry: string; text: string; issues: BulletIssue[] };

const WEAK_OPENERS = /^(responsible for|worked on|working on|helped|assisted|involved in|participated in|tasked with|duties included|was part of)\b/i;
const ACTION_VERBS = new Set(
  ("achieved added analyzed architected automated boosted built configured containerized coordinated created cut debugged decreased delivered deployed designed developed directed documented drove eliminated enabled engineered enhanced established expanded generated implemented improved increased integrated introduced launched led maintained managed mentored migrated modeled monitored optimized orchestrated organized owned planned presented produced programmed published rebuilt reduced refactored redesigned released resolved restructured reviewed scaled secured shipped simplified solved spearheaded standardized streamlined tested trained transformed upgraded wrote").split(" ")
);
const BUZZWORDS = /\b(hard[- ]?working|team player|go[- ]?getter|synergy|detail[- ]oriented|self[- ]motivated|passionate|rockstar|ninja|guru|results[- ]driven|think outside the box)\b/i;

export function reviewBullet(text: string): BulletIssue[] {
  const clean = String(text || "").replace(/^[\s•\-*]+/, "").trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const issues: BulletIssue[] = [];
  if (WEAK_OPENERS.test(clean)) issues.push({ code: "weak-opener", message: "Starts with a passive phrase. Lead with what you did, e.g. Built, Fixed, Led." });
  else if (!ACTION_VERBS.has(words[0].toLowerCase().replace(/[^a-z]/g, ""))) issues.push({ code: "no-action-verb", message: "Does not start with a strong action verb." });
  // Version numbers such as "React 18" or "ES6" are not evidence of impact.
  const measurable = clean.replace(/\b[A-Za-z]+[\s-]?v?\d+(\.\d+)*\+?/g, (m) => (/^(by|to|from|of|over|under|for)\b/i.test(m) ? m : " "));
  if (!/\d/.test(measurable)) issues.push({ code: "no-number", message: "No measurable result. Add a number only if you can verify it (users, time saved, %, volume)." });
  if (words.length > 32) issues.push({ code: "too-long", message: `Too long (${words.length} words). Aim for under 32.` });
  if (words.length < 6) issues.push({ code: "too-short", message: "Too short to show what you did and why it mattered." });
  if (/\b(I|my|me|we|our)\b/.test(clean)) issues.push({ code: "first-person", message: "Drop I / my / we; resume bullets are written without pronouns." });
  if (BUZZWORDS.test(clean)) issues.push({ code: "buzzword", message: "Replace the buzzword with evidence of what you actually did." });
  return issues;
}

export function reviewResumeBullets(parsedData: any): { total: number; clean: number; items: BulletReview[] } {
  const items: BulletReview[] = [];
  for (const section of ["experience", "projects"] as const) {
    const entries = Array.isArray(parsedData?.[section]) ? parsedData[section] : [];
    entries.forEach((entry: any, entryIndex: number) => {
      const label = [entry?.role || entry?.name || entry?.title, entry?.company].filter(Boolean).join(" · ") || `${section === "projects" ? "Project" : "Experience"} ${entryIndex + 1}`;
      (Array.isArray(entry?.bullets) ? entry.bullets : []).forEach((bullet: unknown, bulletIndex: number) => {
        if (typeof bullet !== "string" || !bullet.trim()) return;
        items.push({ section, entryIndex, bulletIndex, entry: label, text: bullet, issues: reviewBullet(bullet) });
      });
    });
  }
  return { total: items.length, clean: items.filter((item) => item.issues.length === 0).length, items };
}
