/**
 * Question-first bullet rewrite. The candidate supplies the facts; this only arranges them.
 * An AI rewrite is accepted only if it adds no number or named tool that the candidate did not give.
 */
import { aiService } from "../ai/ai.service.js";
import { ApiError } from "../utils/ApiError.js";
import { findRecordById } from "../utils/repository.js";

export type RewriteAnswers = { did?: string; how?: string; result?: string };

const tidy = (value: unknown) => String(value || "").replace(/\s+/g, " ").trim().replace(/[.;,]+$/, "").slice(0, 200);
const lowerFirst = (value: string) => (/^[A-Z][a-z]/.test(value) ? value[0].toLowerCase() + value.slice(1) : value);

/** Deterministic sentence built only from the answers. */
export function composeBullet(answers: RewriteAnswers): string {
  const did = tidy(answers.did).replace(/^I\s+/i, "");
  if (!did) return "";
  const how = tidy(answers.how);
  const result = tidy(answers.result).replace(/^I\s+/i, "");
  let sentence = did[0].toUpperCase() + did.slice(1);
  if (how) sentence += /^(using|with|by|through|in)\b/i.test(how) ? ` ${lowerFirst(how)}` : ` using ${how}`;
  if (result) {
    const startsWithOutcome = /^(cut|reduced|increased|improved|saved|doubled|raised|lowered|grew|helped|made|let|enabled)\b/i.test(result);
    sentence += startsWithOutcome ? `, which ${lowerFirst(result)}` : `, ${lowerFirst(result)}`;
  }
  return sentence;
}

/** True when the rewrite states no number or named thing that is absent from the candidate's own words. */
export function addsNoNewFacts(rewrite: string, source: string): boolean {
  const known = source.toLowerCase();
  const numbers = (text: string) => text.replace(/,(?=\d{3})/g, "").match(/\d+(\.\d+)?/g) || [];
  const knownNumbers = new Set(numbers(source));
  if (numbers(rewrite).some((value) => !knownNumbers.has(value))) return false;
  // Capitalised words (except the opening verb) and tokens such as C++ or Node.js are names of things.
  const named = rewrite.split(/\s+/).slice(1).map((word) => word.replace(/^[("']+|[)"',.;:]+$/g, "")).filter((word) => /^[A-Z]|[a-z][A-Z]|\.[a-z]|[+#]/.test(word));
  return named.every((word) => known.includes(word.toLowerCase()));
}

export async function rewriteBullet(userId: string, resumeId: string, bullet: string, answers: RewriteAnswers) {
  const resume = await findRecordById("resumes", resumeId);
  if (!resume || String(resume.userId) !== userId) throw new ApiError(404, "Resume not found");
  const composed = composeBullet(answers);
  if (!composed) throw new ApiError(400, "Say what you did first");

  const source = [bullet, answers.did, answers.how, answers.result].map(tidy).filter(Boolean).join(". ");
  if (aiService.status().providerConfigured) {
    const ai = await aiService.rewriteBullet(userId, { original: tidy(bullet), answers: { did: tidy(answers.did), how: tidy(answers.how), result: tidy(answers.result) }, fallback: composed });
    const text = tidy((ai as any)?.bullet);
    if (text && text !== composed && text.split(" ").length <= 40 && addsNoNewFacts(text, source)) return { suggestion: text, usedAi: true };
  }
  return { suggestion: composed, usedAi: false };
}
