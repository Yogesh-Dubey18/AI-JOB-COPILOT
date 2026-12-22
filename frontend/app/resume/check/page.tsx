"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeading } from "@/components/shared/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { pickResumeId, setActiveResumeId } from "@/lib/active-resume";
import { fromForm, missingFields, toForm, type ResumeForm, type SectionKey } from "@/lib/resume-form";

const area = "w-full rounded-md border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/30";

const SECTIONS: { key: SectionKey; title: string; add: string; fields: [string, string][]; bullets: boolean }[] = [
  { key: "experience", title: "Experience", add: "Add a job", fields: [["role", "Job title"], ["company", "Company"], ["duration", "Dates"]], bullets: true },
  { key: "projects", title: "Projects", add: "Add a project", fields: [["name", "Project name"], ["tech", "Technologies"]], bullets: true },
  { key: "education", title: "Education", add: "Add education", fields: [["degree", "Degree"], ["institution", "College or school"], ["year", "Year"]], bullets: false }
];

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      {label}
      <Input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export default function ResumeCheckPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const resumes = useQuery({ queryKey: ["resumes"], queryFn: () => api.get<any[]>("/resumes"), retry: false });
  const [resumeId, setResumeId] = useState("");
  const [form, setForm] = useState<ResumeForm | null>(null);
  const [loadedId, setLoadedId] = useState("");
  const [dirty, setDirty] = useState(false);

  const list = resumes.data || [];
  const selected = list.find((resume) => resume._id === resumeId);

  useEffect(() => {
    if (!resumeId && resumes.data?.length) setResumeId(pickResumeId(resumes.data));
  }, [resumes.data, resumeId]);

  // Load a resume into the form once per selection, so a background refetch never wipes unsaved typing.
  useEffect(() => {
    if (selected && loadedId !== selected._id) {
      setForm(toForm(selected.parsedData));
      setLoadedId(selected._id);
      setDirty(false);
      setActiveResumeId(selected._id);
    }
  }, [selected, loadedId]);

  const save = useMutation({
    mutationFn: () => api.patch<any>("/resumes/" + resumeId + "/parsed-data", { parsedData: fromForm(form!) }),
    onSuccess: () => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
    }
  });

  const update = (change: (next: ResumeForm) => void) => {
    setForm((current) => {
      if (!current) return current;
      const next: ResumeForm = JSON.parse(JSON.stringify(current));
      change(next);
      return next;
    });
    setDirty(true);
    save.reset();
  };

  const continueToFix = async () => {
    if (dirty) await save.mutateAsync();
    router.push("/resume/analyzer");
  };

  const missing = form ? missingFields(form) : [];

  return (
    <AppShell>
      <PageHeading title="Check what we read" description="Scores and resumes are built from this. Fix anything the file reader got wrong before you go on." />

      {resumes.isLoading ? <p className="text-sm text-muted-foreground">Loading your resume...</p> : null}
      {resumes.isError ? <p role="alert" className="text-sm text-danger">Could not load your resumes.</p> : null}
      {!resumes.isLoading && !resumes.isError && !list.length ? (
        <p className="text-sm text-muted-foreground">No resume yet. <Link href="/resume/upload" className="font-medium text-primary hover:underline">Upload one first</Link>.</p>
      ) : null}

      {form ? (
        <div className="space-y-4">
          <label className="block max-w-md space-y-1 text-sm font-medium">
            Resume
            <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={resumeId} onChange={(event) => setResumeId(event.target.value)}>
              {list.map((resume) => <option key={resume._id} value={resume._id}>{resume.fileName || "Untitled"}</option>)}
            </select>
          </label>

          {missing.length ? (
            <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>Not found in your resume: {missing.join(", ")}. Add them below if your resume has them.</p>
            </div>
          ) : (
            <div className="flex gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <p>All main sections were found. Still read them once: the reader can put text in the wrong box.</p>
            </div>
          )}

          <Card>
            <CardHeader><CardTitle className="text-base">Contact</CardTitle></CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              <Field label="Name" value={form.name} onChange={(value) => update((next) => { next.name = value; })} />
              <Field label="Email" value={form.email} onChange={(value) => update((next) => { next.email = value; })} />
              <Field label="Phone" value={form.phone} onChange={(value) => update((next) => { next.phone = value; })} />
              <label className="block space-y-1 text-sm font-medium md:col-span-3">
                Links (one per line)
                <textarea className={`${area} min-h-20`} value={form.links} onChange={(event) => update((next) => { next.links = event.target.value; })} />
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Summary and skills</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <label className="block space-y-1 text-sm font-medium">
                Summary
                <textarea className={`${area} min-h-24`} value={form.summary} onChange={(event) => update((next) => { next.summary = event.target.value; })} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                Skills (comma separated)
                <textarea className={`${area} min-h-20`} value={form.skills} onChange={(event) => update((next) => { next.skills = event.target.value; })} />
              </label>
            </CardContent>
          </Card>

          {SECTIONS.map((section) => (
            <Card key={section.key}>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">{section.title}</CardTitle>
                <Button type="button" size="sm" variant="outline" onClick={() => update((next) => { next[section.key].push({}); })}>
                  <Plus className="h-4 w-4" /> {section.add}
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {form[section.key].length === 0 ? <p className="text-sm text-muted-foreground">Nothing found.</p> : null}
                {form[section.key].map((entry, index) => (
                  <div key={index} className="space-y-3 rounded-xl border p-4">
                    <div className="grid gap-3 md:grid-cols-3">
                      {section.fields.map(([field, label]) => (
                        <Field key={field} label={label} value={String(entry[field] || "")} onChange={(value) => update((next) => { next[section.key][index][field] = value; })} />
                      ))}
                    </div>
                    {section.bullets ? (
                      <label className="block space-y-1 text-sm font-medium">
                        Bullet points (one per line)
                        <textarea className={`${area} min-h-28`} value={String(entry.bulletText || "")} onChange={(event) => update((next) => { next[section.key][index].bulletText = event.target.value; })} />
                      </label>
                    ) : null}
                    <button type="button" className="flex items-center gap-1 text-xs font-medium text-danger hover:underline" onClick={() => update((next) => { next[section.key].splice(index, 1); })}>
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}

          <Card>
            <CardHeader><CardTitle className="text-base">Certifications</CardTitle></CardHeader>
            <CardContent>
              <textarea aria-label="Certifications, one per line" className={`${area} min-h-20`} value={form.certifications} onChange={(event) => update((next) => { next.certifications = event.target.value; })} />
            </CardContent>
          </Card>

          <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-card p-3 shadow-soft md:bottom-4">
            <span className="mr-auto text-sm text-muted-foreground">
              {save.isError ? <span role="alert" className="text-danger">{save.error instanceof Error ? save.error.message : "Could not save."}</span> : dirty ? "You have unsaved changes." : save.isSuccess ? "Saved." : ""}
            </span>
            <Button type="button" variant="outline" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving..." : "Save"}</Button>
            <Button type="button" disabled={save.isPending} onClick={() => void continueToFix().catch(() => {})}>{dirty ? "Save and continue" : "Looks right, continue"}</Button>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
