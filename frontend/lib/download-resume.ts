import { getStoredAccessToken } from "@/lib/auth-session";

/** Downloads the PDF of a saved resume version. */
export async function downloadResumePdf(versionId: string, name: string) {
  const token = getStoredAccessToken();
  const origin = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(/\/api\/?$/, "");
  const response = await fetch(`${origin}/api/pdf-export/resume`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ id: versionId })
  });
  if (!response.ok) throw new Error("Could not generate the PDF. Please try again.");
  const url = window.URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `Resume_${(name || "resume").replace(/[^a-zA-Z0-9_-]+/g, "_")}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
