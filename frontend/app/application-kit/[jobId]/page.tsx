import { redirect } from "next/navigation";

/**
 * /application-kit/[jobId] — canonical alias that forwards to /apply-assistant
 * with the jobId pre-populated via search params.
 * This avoids duplicating the application kit UI.
 */
export default async function ApplicationKitJobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  redirect(`/apply-assistant?jobId=${encodeURIComponent(jobId)}`);
}
