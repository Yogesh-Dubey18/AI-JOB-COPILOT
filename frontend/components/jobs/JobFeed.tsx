"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type FeedJob = {
  id: string;
  title: string;
  company: string;
  location?: string;
  /** null = not rated: no resume yet, or the posting lists no recognisable skills. */
  matchScore: number | null;
  matchedSkills?: string[];
  missingSkills?: string[];
};

async function fetchMatchedJobs() {
  const data = await api.get<any>("/jobs/matched");
  return Array.isArray(data) ? data : (data?.data || []);
}

export function DashboardJobFeed() {
  const { data: rawJobs, isLoading, error } = useQuery({
    queryKey: ["matchedJobs"],
    queryFn: fetchMatchedJobs,
    retry: false
  });

  const jobs: FeedJob[] = Array.isArray(rawJobs) ? rawJobs : [];
  const anyRated = jobs.some((job) => typeof job.matchScore === "number");

  if (isLoading) return <div className="p-6 text-center text-muted-foreground">Loading your daily matched jobs...</div>;
  if (error) return <div className="p-6 text-center text-red-500">Failed to load job feed.</div>;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-foreground">Daily AI Job Feed</h1>
      {jobs.length > 0 && !anyRated ? (
        <p className="text-sm text-muted-foreground">
          Matches are not scored yet. <Link className="underline" href="/resume/upload">Upload a resume</Link> to see how each job fits your skills.
        </p>
      ) : null}
      {jobs.length === 0 ? <p className="text-sm text-muted-foreground">No jobs to show yet.</p> : null}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {jobs.map((job) => {
          const rated = typeof job.matchScore === "number";
          return (
            <div key={job.id} className="bg-card border border-border rounded-xl p-5 shadow-sm space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start gap-2">
                  <h3 className="font-semibold text-lg">{job.title}</h3>
                  <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${
                    !rated ? "bg-muted text-muted-foreground" : (job.matchScore as number) >= 70 ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"
                  }`}>
                    {rated ? `${job.matchScore}% skills match` : "Not rated"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{[job.company, job.location].filter(Boolean).join(" • ")}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {job.matchedSkills?.map((skill) => (
                    <span key={"have-" + skill} className="bg-green-50 text-green-700 text-xs px-2 py-0.5 rounded">Have: {skill}</span>
                  ))}
                  {job.missingSkills?.map((skill) => (
                    <span key={"miss-" + skill} className="bg-red-50 text-red-700 text-xs px-2 py-0.5 rounded">Missing: {skill}</span>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <Link
                  href={`/jobs/${job.id}`}
                  className="flex-1 text-center border border-border hover:bg-muted font-medium py-2 px-4 rounded-lg transition-colors text-sm"
                >
                  View job
                </Link>
                <Link
                  href={`/jobs/${job.id}/tailor-resume`}
                  className="flex-1 text-center bg-[#EF6637] hover:bg-[#d8552b] text-white font-medium py-2 px-4 rounded-lg transition-colors text-sm"
                >
                  Tailor resume
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default DashboardJobFeed;
