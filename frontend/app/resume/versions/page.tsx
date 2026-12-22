"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { downloadResumePdf } from "@/lib/download-resume";

export default function ResumeVersionsPage() {
  const versions = useQuery({ queryKey: ["resume-versions"], queryFn: () => api.get<any[]>("/resumes/versions"), retry: false });
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const download = async (version: any) => {
    setBusyId(version._id);
    setError("");
    try {
      await downloadResumePdf(version._id, version.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <AppShell>
      <PageHeading title="Resume version history" description="Every role-specific and job-specific resume you generated, ready to download." />
      {error ? <p role="alert" className="mb-4 text-sm text-danger">{error}</p> : null}
      {versions.isLoading ? <p className="text-sm text-muted-foreground">Loading versions...</p> : null}
      {versions.isError ? <p role="alert" className="text-sm text-danger">Could not load your versions.</p> : null}
      {!versions.isLoading && !versions.isError && !(versions.data || []).length ? (
        <p className="text-sm text-muted-foreground">
          No versions yet. Generate one from the <Link href="/resume/analyzer" className="font-medium text-primary hover:underline">Resume Analyzer</Link>.
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(versions.data || []).map((version) => (
          <Card key={version._id}>
            <CardHeader><CardTitle className="text-base">{version.title}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {version.atsScore > 0 ? <Badge>ATS {version.atsScore}</Badge> : null}
                {version.targetRole ? <span>{version.targetRole}</span> : null}
              </div>
              {version.createdAt ? <p className="text-xs text-muted-foreground">{new Date(version.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p> : null}
              <Button variant="outline" size="sm" disabled={busyId === version._id} onClick={() => download(version)}>
                <Download className="h-4 w-4" /> {busyId === version._id ? "Preparing..." : "Download PDF"}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
