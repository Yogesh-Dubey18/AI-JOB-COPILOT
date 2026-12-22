/**
 * Board columns for the application tracker, mapped to the statuses the backend really stores
 * (see backend/src/models/Application.ts). A card is shown in the column its real status belongs to,
 * and dropping a card on a column sets that column's canonical status. No UI-only statuses.
 */
export type StageId = "saved" | "applied" | "interviewing" | "offer" | "rejected" | "withdrawn";

export const STAGES: { id: StageId; label: string; dropStatus: string; statuses: string[] }[] = [
  { id: "saved", label: "Saved", dropStatus: "Saved", statuses: ["Saved"] },
  { id: "applied", label: "Applied", dropStatus: "Applied", statuses: ["Applied", "Resume Viewed"] },
  {
    id: "interviewing",
    label: "Interviewing",
    dropStatus: "Interview Scheduled",
    statuses: ["Interview Scheduled", "HR Call", "Assignment", "Technical Round", "Technical Round 1", "Technical Round 2", "Managerial Round", "HR Round"]
  },
  { id: "offer", label: "Offer", dropStatus: "Offer", statuses: ["Offer", "Selected"] },
  { id: "rejected", label: "Rejected", dropStatus: "Rejected", statuses: ["Rejected"] },
  { id: "withdrawn", label: "Withdrawn", dropStatus: "Withdrawn", statuses: ["Withdrawn"] }
];

/** Which column a status belongs to. Unknown or legacy values (e.g. "Discovered") land in Saved, never vanish. */
export function stageForStatus(status?: string): StageId {
  const found = STAGES.find((stage) => stage.statuses.includes(String(status)));
  return found ? found.id : "saved";
}

const CLOSED = new Set(["Rejected", "Withdrawn", "Selected"]);

export type FollowUpState = { kind: "none" | "overdue" | "soon" | "scheduled"; label: string };

/** Follow-up chip for a card, computed from the date now (the stored followUpStatus can be stale). */
export function followUpState(nextFollowUpDate: unknown, status: string | undefined, now: Date = new Date()): FollowUpState {
  if (!nextFollowUpDate || CLOSED.has(String(status))) return { kind: "none", label: "" };
  const due = new Date(String(nextFollowUpDate));
  if (Number.isNaN(due.getTime())) return { kind: "none", label: "" };
  const day = 24 * 60 * 60 * 1000;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const days = Math.round((dueDay - startOfToday) / day);
  if (days < 0) return { kind: "overdue", label: days === -1 ? "Follow-up was due yesterday" : `Follow-up overdue by ${-days} days` };
  if (days === 0) return { kind: "soon", label: "Follow up today" };
  if (days === 1) return { kind: "soon", label: "Follow up tomorrow" };
  return { kind: "scheduled", label: `Follow up ${due.toLocaleDateString(undefined, { day: "numeric", month: "short" })}` };
}

/** "YYYY-MM-DD" in the viewer's local calendar, for <input type="date"> (slicing the UTC ISO string can be a day off). */
export function toDateInputValue(value: unknown): string {
  if (!value) return "";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local 09:00 on a picked "YYYY-MM-DD" day, as the ISO string the API stores. */
export function followUpIsoFromInput(day: string): string {
  return new Date(day + "T09:00:00").toISOString();
}
