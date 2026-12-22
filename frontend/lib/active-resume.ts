/** The resume the user is working on, carried across the Upload, Check, Fix and Export steps. */
const KEY = "ajc_active_resume";

export function getActiveResumeId(): string {
  return typeof window === "undefined" ? "" : window.sessionStorage.getItem(KEY) || "";
}

export function setActiveResumeId(id: string) {
  if (typeof window !== "undefined" && id) window.sessionStorage.setItem(KEY, id);
}

/** The remembered resume if it still exists, otherwise the newest one (the API lists newest first). */
export function pickResumeId(resumes: { _id: string }[] | undefined): string {
  if (!resumes?.length) return "";
  const active = getActiveResumeId();
  return resumes.some((resume) => resume._id === active) ? active : resumes[0]._id;
}
