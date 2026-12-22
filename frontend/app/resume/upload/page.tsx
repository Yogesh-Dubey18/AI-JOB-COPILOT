"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Linkedin, Upload } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeading } from "@/components/shared/page-heading";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/status-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { setActiveResumeId } from "@/lib/active-resume";
import { api } from "@/lib/api";
import { toast } from "sonner";

const MAX_RESUME_SIZE = 5 * 1024 * 1024;
const RESUME_TYPES = [".pdf", ".docx", ".txt"];

export default function ResumeUploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [anonymizePreview, setAnonymizePreview] = useState(false);
  const upload = useMutation({
    mutationFn: async () => {
      const data = new FormData();
      if (file) data.append("resume", file);
      data.append("isBaseResume", "true");
      data.append("anonymizePreview", String(anonymizePreview));
      return api.post<any>("/resumes/upload", data);
    },
    onSuccess: () => {
      toast.success("Resume uploaded and parsed successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to upload resume.");
    }
  });
  const handleFile = (selected: File | null) => {
    setFileError("");
    setFile(null);
    if (!selected) return;
    const isAllowed = RESUME_TYPES.some((extension) => selected.name.toLowerCase().endsWith(extension));
    if (!isAllowed) {
      setFileError("Upload a PDF, DOCX, or TXT resume file.");
      return;
    }
    if (selected.size > MAX_RESUME_SIZE) {
      setFileError("Resume file must be 5 MB or smaller.");
      return;
    }
    setFile(selected);
  };
  return (
    <AppShell>
      <PageHeading title="Resume upload" description="Upload PDF, DOCX, or TXT. The backend validates type and size, extracts text, parses key sections, and saves a base resume." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Upload base resume</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Input aria-label="Resume file" type="file" accept=".pdf,.docx,.txt" onChange={(event) => handleFile(event.target.files?.[0] || null)} />
            <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
              <input className="mt-1" type="checkbox" checked={anonymizePreview} onChange={(event) => setAnonymizePreview(event.target.checked)} />
              <span>
                <span className="block font-medium">Generate anonymized preview</span>
                <span className="text-muted-foreground">Redacts name, email, phone, and links in the preview used for bias-aware analysis review.</span>
              </span>
            </label>
            {fileError ? <p role="alert" className="text-sm text-danger">{fileError}</p> : null}
            <Button type="button" disabled={!file || upload.isPending} onClick={() => upload.mutate()} aria-busy={upload.isPending}><Upload className="h-4 w-4" /> {upload.isPending ? "Uploading..." : "Upload resume"}</Button>
            {file ? <p className="text-sm text-muted-foreground">{file.name} - {(file.size / 1024 / 1024).toFixed(2)} MB</p> : null}
            {upload.isError ? <ErrorState description={upload.error instanceof Error ? upload.error.message : "Could not upload resume."} /> : null}
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="flex items-center gap-2 font-medium"><Linkedin className="h-4 w-4" /> LinkedIn import</div>
              <p className="mt-1 text-muted-foreground">Provider-ready only. Enable official LinkedIn OAuth credentials before importing profile data. No scraping or credential collection is used.</p>
            </div>
          </CardContent>
        </Card>
        <Card data-testid="upload-guide">
          <CardHeader>
            <CardTitle>Resume Upload Guide</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>To ensure high-accuracy parsing and best ATS matching results, please follow these guidelines:</p>
            <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
              <li><strong>Supported Formats:</strong> PDF, DOCX and TXT files are supported.</li>
              <li><strong>File Size Limit:</strong> Maximum allowed file size is 5MB.</li>
              <li><strong>Use Text-Based PDFs:</strong> Do not upload image-only or scanned PDFs. The parser extracts text content directly.</li>
              <li><strong>Recommended Sections:</strong> Ensure your resume explicitly includes: <em>Summary, Skills, Projects, Experience, Education,</em> and <em>Links</em> (GitHub/LinkedIn).</li>
              <li><strong>Anonymize/Redact Mode:</strong> Enabling this mode redacts personally identifiable information (name, email, phone, links) in the preview. It protects your privacy when sharing resumes with external AI APIs.</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Next step</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {upload.isPending ? <LoadingState title="Reading your resume" description="Extracting text and finding your sections." /> : null}
            {!upload.isPending && !upload.data?.parsedData ? <EmptyState title="Nothing uploaded yet" description="After the upload you will check what was read, then fix and export." /> : null}
            {upload.data?.parsedData ? (
              <div className="space-y-3 text-sm">
                {upload.data.parsedData.redactedPreview ? (
                  <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                    Anonymized preview generated. Redacted fields: {(upload.data.parsedData.redactedFields || []).join(", ") || "none"}.
                  </div>
                ) : null}
                <p>Your resume was read. Check that each detail landed in the right place before you rely on any score.</p>
                <Link href="/resume/check" onClick={() => setActiveResumeId(upload.data._id)}>
                  <Button type="button">Check what we read <ArrowRight className="h-4 w-4" /></Button>
                </Link>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
