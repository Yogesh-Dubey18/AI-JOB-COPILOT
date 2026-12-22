"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

export type BulletItem = {
  section: "experience" | "projects";
  entryIndex: number;
  bulletIndex: number;
  entry: string;
  text: string;
  issues: { code: string; message: string }[];
};

/** Bullet-by-bullet feedback with in-place editing. The candidate writes the fix; nothing is invented for them. */
export function BulletReview({
  resumeId,
  parsedData,
  review,
  onSaved
}: {
  resumeId: string;
  parsedData: any;
  review: { total: number; clean: number; items: BulletItem[] };
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [showClean, setShowClean] = useState(false);

  const save = useMutation({
    mutationFn: (item: BulletItem) => {
      const entries = JSON.parse(JSON.stringify(parsedData?.[item.section] || []));
      const bullets = entries[item.entryIndex]?.bullets;
      // Guard against the resume having changed since the analysis ran.
      if (!bullets || bullets[item.bulletIndex] !== item.text) throw new Error("This resume changed. Run Analyze again, then edit.");
      bullets[item.bulletIndex] = draft.trim();
      return api.patch("/resumes/" + resumeId + "/parsed-data", { parsedData: { [item.section]: entries } });
    },
    onSuccess: () => {
      setEditing(null);
      onSaved();
    }
  });

  const [asking, setAsking] = useState<string | null>(null);
  const [answers, setAnswers] = useState({ did: "", how: "", result: "" });
  const rewrite = useMutation({
    mutationFn: (item: BulletItem) => api.post<{ suggestion: string; usedAi: boolean }>("/resumes/" + resumeId + "/rewrite-bullet", { bullet: item.text, answers })
  });
  const askAbout = (key: string) => {
    rewrite.reset();
    setEditing(null);
    setAsking(key);
    setAnswers({ did: "", how: "", result: "" });
  };

  if (!review.total) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-base">Bullet-by-bullet check</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          No experience or project bullets were detected. Add them in the Resume Builder, then run Analyze again.
        </CardContent>
      </Card>
    );
  }

  const visible = review.items.filter((item) => showClean || item.issues.length > 0);

  return (
    <Card data-testid="bullet-review">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Bullet-by-bullet check</CardTitle>
        <span className="text-sm text-muted-foreground">{review.clean} of {review.total} bullets are clean</span>
      </CardHeader>
      <CardContent className="space-y-3">
        {visible.length === 0 ? <p className="text-sm text-muted-foreground">No issues found in your bullets.</p> : null}
        {visible.map((item) => {
          const key = `${item.section}-${item.entryIndex}-${item.bulletIndex}`;
          return (
            <div key={key} className="rounded-xl border p-4">
              <p className="text-xs font-medium text-muted-foreground">{item.entry}</p>
              {editing === key ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    aria-label="Edit bullet"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    className="min-h-28 w-full rounded-md border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!draft.trim() || save.isPending} onClick={() => save.mutate(item)}>{save.isPending ? "Saving..." : "Save"}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                  </div>
                  {save.isError ? <p role="alert" className="text-sm text-danger">{save.error instanceof Error ? save.error.message : "Could not save."}</p> : null}
                </div>
              ) : (
                <div className="mt-1 flex items-start justify-between gap-3">
                  <p className="text-sm leading-relaxed">{item.text}</p>
                  <Button size="sm" variant="outline" aria-label={`Edit bullet: ${item.text}`} onClick={() => { save.reset(); setEditing(key); setDraft(item.text); }}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                </div>
              )}
              {editing === key && rewrite.data ? (
                <p className="mt-2 text-xs text-muted-foreground">Built from your answers{rewrite.data.usedAi ? " and polished by AI" : ""}. Check every word is true before you save.</p>
              ) : null}
              {asking === key ? (
                <div className="mt-3 space-y-3 rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Answer in your own words. Only what you write here goes into the new line.</p>
                  {([
                    ["did", "What did you do?", "Rebuilt the customer dashboard"],
                    ["how", "With which tools or method? (optional)", "React and lazy loading"],
                    ["result", "What changed? Add a number only if you know it (optional)", "cut load time by 40%"]
                  ] as const).map(([field, label, example]) => (
                    <label key={field} className="block space-y-1 text-xs font-medium">
                      {label}
                      <Input value={answers[field]} placeholder={example} onChange={(event) => setAnswers((prev) => ({ ...prev, [field]: event.target.value }))} />
                    </label>
                  ))}
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={!answers.did.trim() || rewrite.isPending}
                      onClick={() => rewrite.mutate(item, { onSuccess: (data) => { setDraft(data.suggestion); setEditing(key); setAsking(null); save.reset(); } })}
                    >
                      {rewrite.isPending ? "Writing..." : "Write my bullet"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>Cancel</Button>
                  </div>
                  {rewrite.isError ? <p role="alert" className="text-sm text-danger">{rewrite.error instanceof Error ? rewrite.error.message : "Could not write the bullet."}</p> : null}
                </div>
              ) : item.issues.length && editing !== key ? (
                <button type="button" className="mt-3 text-xs font-semibold text-primary hover:underline" onClick={() => askAbout(key)}>Help me rewrite this</button>
              ) : null}
              {item.issues.length ? (
                <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                  {item.issues.map((issue) => <li key={issue.code} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />{issue.message}</li>)}
                </ul>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Looks good</p>
              )}
            </div>
          );
        })}
        {review.clean > 0 ? (
          <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setShowClean((value) => !value)}>
            {showClean ? "Hide clean bullets" : `Show ${review.clean} clean bullets`}
          </button>
        ) : null}
      </CardContent>
    </Card>
  );
}
