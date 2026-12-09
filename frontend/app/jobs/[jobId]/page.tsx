import { JobDetailClient } from "@/components/jobs/job-detail-client";

// Next 16: route params are a Promise and must be awaited.
export default async function JobDetailPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  return <JobDetailClient jobId={jobId} />;
}
