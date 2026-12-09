/** API access for code that runs on the Next.js server (metadata, SEO), where relative "/api" does not work. */

const PRODUCTION_API = "https://ai-job-copilot-backend-l6ut.onrender.com/api";
const LOCAL_API = "http://localhost:5000/api";

export const SERVER_FETCH_TIMEOUT_MS = 4000;

export function serverApiBase(env: Record<string, string | undefined> = process.env) {
  // Local development and tests must never silently talk to the live backend.
  return env.NEXT_PUBLIC_API_URL || (env.NODE_ENV === "production" ? PRODUCTION_API : LOCAL_API);
}

/** Public portfolio data for page metadata, or null if unavailable or too slow (a sleeping backend must not stall the page). */
export async function fetchPublicPortfolio(slug: string, timeoutMs = SERVER_FETCH_TIMEOUT_MS): Promise<any | null> {
  try {
    const response = await fetch(`${serverApiBase()}/portfolios/public/${encodeURIComponent(slug)}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(timeoutMs)
    } as RequestInit);
    if (!response.ok) return null;
    const json = await response.json();
    return json?.data || json || null;
  } catch {
    return null;
  }
}
