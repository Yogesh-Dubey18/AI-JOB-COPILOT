"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Braces, Briefcase, FileText, MapPin, ShieldAlert, Sparkles, Wallet } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api";
import { formatSalary } from "@/lib/format-salary";
import { SourceAttribution } from "@/components/jobs/source-attribution";

type FitDetail = { score: number; reason: string };

function FitRow({
  icon: Icon,
  label,
  fit
}: {
  icon: typeof MapPin;
  label: string;
  fit?: FitDetail;
}) {
  if (!fit) return null;
  const tone = fit.score >= 70 ? "text-emerald-600" : fit.score >= 45 ? "text-amber-600" : "text-red-600";
  return (
    <div className="space-y-1 rounded-md border p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Icon className="h-4 w-4 text-muted-foreground" />
          {label}
        </div>
        <span className={"text-sm font-semibold " + tone}>{fit.score}%</span>
      </div>
      <Progress value={fit.score} className="h-1.5" />
      <p className="text-xs text-muted-foreground">{fit.reason}</p>
    </div>
  );
}

export function JobDetailClient({ jobId }: { jobId: string }) {
  const job = useQuery({ queryKey: ["job", jobId], queryFn: () => api.get<any>("/jobs/" + jobId), retry: false });
  const match = useMutation({ mutationFn: () => api.post<any>("/jobs/" + jobId + "/match", {}) });
  const qc = useQueryClient();
  const apps = useQuery({ queryKey: ["applications"], queryFn: () => api.get<any[]>("/applications"), retry: false });
  const tracked = (Array.isArray(apps.data) ? apps.data : []).find((a: any) => String(a.jobId) === jobId);
  const applied = !!tracked && tracked.status !== "Saved";
  const saved = !!tracked && tracked.status === "Saved";
  const toggleSaved = useMutation({
    mutationFn: () => saved
      ? api.delete("/applications/" + (tracked._id || tracked.id))
      : api.post("/applications", { jobId, company: job.data?.company, role: job.data?.title, status: "Saved" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["applications"] });
      void qc.invalidateQueries({ queryKey: ["jobs"] });
    }
  });
  const data = job.data;
  const matchData = match.data;
  const matchScore = typeof matchData?.matchScore === "number" ? matchData.matchScore : null;
  const salary = formatSalary(data);

  return (
    <AppShell>
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">{data?.title || "Job detail"}</h1>
          <p className="mt-2 text-muted-foreground">{[data?.company, data?.location, data?.jobType].filter(Boolean).join(" • ")}</p>
          {job.isError ? <p className="mt-2 text-sm text-red-600">Could not load this job. It may have expired or been removed.</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={"/jobs/" + jobId + "/tailor-resume"}><Button><FileText className="h-4 w-4" /> Tailor resume</Button></Link>
          <Button variant="outline" onClick={() => match.mutate()}><Sparkles className="h-4 w-4" /> Match</Button>
          <Button
            title={applied ? "Applied" : saved ? "Remove from saved" : "Save job"}
            aria-label={applied ? "Applied" : saved ? "Remove this job from saved" : "Save this job"}
            aria-pressed={saved}
            variant="outline"
            className="w-10 px-0"
            disabled={!data || applied || toggleSaved.isPending}
            onClick={() => toggleSaved.mutate()}
          >
            <Bookmark className={"h-4 w-4 " + (saved || applied ? "fill-primary text-primary" : "")} />
          </Button>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_.8fr]">
        <Card>
          <CardHeader><CardTitle>Job description</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {data ? <SourceAttribution job={data} /> : null}
            <p className="whitespace-pre-line text-sm text-muted-foreground">{data?.description}</p>
            <div className="flex flex-wrap gap-2">
              {(data?.skillsRequired || []).map((skill: string) => <Badge key={skill}>{skill}</Badge>)}
            </div>
            {data ? <p className="text-sm">Salary: {salary || "Not disclosed"}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>AI adviser</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              {matchScore === null ? (
                <p className="text-sm font-medium">{matchData ? "Not enough information to score" : "Not matched yet"}</p>
              ) : (
                <>
                  <div className="text-4xl font-black">{matchScore}%</div>
                  <Progress value={matchScore} />
                </>
              )}
              {matchData?.recommendationReason ? <p className="mt-2 text-sm text-muted-foreground">{matchData.recommendationReason}</p> : null}
              {match.isPending ? <p className="mt-2 text-sm text-muted-foreground">Matching…</p> : null}
              {match.isError ? <p className="mt-2 text-sm text-red-600">{(match.error as Error)?.message || "Matching failed. Please try again."}</p> : null}
            </div>

            {matchData ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase text-muted-foreground">
                  Fit breakdown (based on your profile)
                </p>
                <FitRow icon={MapPin} label="Location fit" fit={matchData.locationFit} />
                <FitRow icon={Wallet} label="Salary fit" fit={matchData.salaryFit} />
                <FitRow icon={Briefcase} label="Experience fit" fit={matchData.experienceFit} />
                {matchData.semanticFit?.available && (
                  <FitRow icon={Braces} label="Conceptual skill fit" fit={matchData.semanticFit} />
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Click "Match" to see how this role fits your saved profile preferences (location, salary, experience level).
              </p>
            )}

            {matchData ? (
              <div className="rounded-md border p-3">
                <p className="font-semibold">Skills you already have</p>
                <p className="text-sm text-muted-foreground">{matchData.matchedSkills?.length ? matchData.matchedSkills.join(", ") : "None found on your resume"}</p>
              </div>
            ) : null}
            {matchData ? (
              <div className="rounded-md border p-3">
                <p className="font-semibold">Missing skills</p>
                <p className="text-sm text-muted-foreground">{matchData.missingSkills?.length ? matchData.missingSkills.join(", ") : "None reported"}</p>
              </div>
            ) : null}
            <div className="flex items-center gap-2 text-sm" title="Estimated from where the listing comes from and a few basic checks. It does not verify this specific company or posting.">
              <ShieldAlert className="h-4 w-4 text-warning" /> Scam risk {data?.scamRiskScore ?? "—"} • Source trust {data?.trustScore ?? "—"}
            </div>
            <p className="text-xs text-muted-foreground">Estimated from where the listing comes from and a few basic checks. It does not verify this specific company or posting. Always check the official posting before sharing personal details or paying anything.</p>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

