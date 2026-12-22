"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, History, PenLine } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { pickResumeId, setActiveResumeId } from "@/lib/active-resume";
import { downloadResumePdf } from "@/lib/download-resume";

export default function ResumeExportPage() {
  const resumes = useQuery({ queryKey: ["resumes"], queryFn: () => api.get<any[]>("/resumes"), retry: false });
  const [resumeId, setResumeId] = useState("");
  const list = resumes.data || [];
  const selected = list.find((resume) => resume._id === resumeId);

  useEffect(() => {
    if (!resumeId && resumes.data?.length) setResumeId(pickResumeId(resumes.data));
  }, [resumes.data, resumeId]);

  const download = useMutation({ mutationFn: () => downloadResumePdf(resumeId, selected?.parsedData?.name || "resume") });

  return (
    <AppShell>
      <PageHeading title="Export your resume" description="Download a clean, one-column PDF made from the details you checked." />
      {!resumes.isLoading && !resumes.isError && !list.length ? (
        <p className="text-sm text-muted-foreground">No resume yet. <Link href="/resume/upload" className="font-medium text-primary hover:underline">Upload one first</Link>.</p>
      ) : null}
      {resumes.isError ? <p role="alert" className="text-sm text-danger">Could not load your resumes.</p> : null}
      {list.length ? (
        <Card className="max-w-xl">
          <CardHeader><CardTitle className="text-base">Download PDF</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <label className="block space-y-1 text-sm font-medium">
              Resume
              <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={resumeId} onChange={(event) => { setResumeId(event.target.value); setActiveResumeId(event.target.value); download.reset(); }}>
                {list.map((resume) => <option key={resume._id} value={resume._id}>{resume.fileName || "Untitled"}</option>)}
              </select>
            </label>
            <Button className="w-full" disabled={!resumeId || download.isPending} onClick={() => download.mutate()}>
              <Download className="h-4 w-4" /> {download.isPending ? "Preparing..." : "Download PDF"}
            </Button>
            {download.isError ? <p role="alert" className="text-sm text-danger">{download.error instanceof Error ? download.error.message : "Download failed."}</p> : null}
            <p className="text-xs text-muted-foreground">Open the file and read it once before you send it to anyone.</p>
            <div className="flex flex-wrap gap-4 border-t pt-4 text-sm">
              <Link href="/resume/versions" className="flex items-center gap-1.5 font-medium text-primary hover:underline"><History className="h-4 w-4" /> Job-specific versions</Link>
              <Link href="/resume/check" className="flex items-center gap-1.5 font-medium text-primary hover:underline"><PenLine className="h-4 w-4" /> Change details</Link>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </AppShell>
  );
}
