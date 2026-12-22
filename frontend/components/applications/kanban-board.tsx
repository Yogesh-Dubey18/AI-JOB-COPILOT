"use client";

import React, { useState, useEffect, type DragEvent } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { STAGES, followUpIsoFromInput, followUpState, stageForStatus, toDateInputValue, type StageId } from "@/lib/application-stages";

export interface KanbanBoardProps {
  applications?: any[];
}

// Cards show only what the application record actually holds: no invented score, role or company.
function toCard(item: any) {
  return {
    ...item,
    id: String(item.id || item._id || ""),
    title: item.title || item.role || item.jobTitle || "Untitled role",
    company: item.company || "Unknown company",
    stage: stageForStatus(item.status),
    matchScore: typeof item.matchScore === "number" ? item.matchScore : null,
  };
}

const CHIP_STYLES: Record<string, string> = {
  overdue: "bg-red-50 text-red-700 border-red-200",
  soon: "bg-amber-50 text-amber-800 border-amber-200",
  scheduled: "bg-muted text-muted-foreground border-border",
};

export function KanbanBoard({ applications }: KanbanBoardProps) {
  const qc = useQueryClient();
  const [cards, setCards] = useState<any[]>(() => (applications || []).map(toCard));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCards((applications || []).map(toCard));
  }, [applications]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["applications"] });
    void qc.invalidateQueries({ queryKey: ["application-insights"] });
  };

  const moveMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch("/applications/" + id + "/status", { status }),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: (err: unknown) => {
      // Put the card back where the server still has it, and say so.
      setCards((applications || []).map(toCard));
      setError(err instanceof Error ? err.message : "Could not move this application. It was put back where it was.");
    },
  });

  const followUpMutation = useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) => api.patch("/applications/" + id + "/follow-up", { nextFollowUpDate: followUpIsoFromInput(date) }),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: (err: unknown) => {
      setCards((applications || []).map(toCard));
      setError(err instanceof Error ? err.message : "Could not save the follow-up date.");
    },
  });

  const setFollowUp = (id: string, day: string) => {
    if (!day) return;
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, nextFollowUpDate: followUpIsoFromInput(day) } : card)));
    followUpMutation.mutate({ id, date: day });
  };

  const moveTo = (id: string, stage: StageId) => {
    const target = STAGES.find((item) => item.id === stage)!;
    const current = cards.find((card) => card.id === id);
    if (!current || current.stage === stage) return;
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, stage, status: target.dropStatus } : card)));
    moveMutation.mutate({ id, status: target.dropStatus });
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, id: string) => {
    e.dataTransfer.setData("application/id", id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (e: DragEvent<HTMLElement>, stage: StageId) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("application/id");
    if (id) moveTo(id, stage);
  };

  return (
    <div>
      {error ? <p role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      <div className="flex gap-4 overflow-x-auto pb-4">
        {STAGES.map((stage) => {
          const columnCards = cards.filter((card) => card.stage === stage.id);
          return (
            <section
              key={stage.id}
              aria-label={`${stage.label} column`}
              className="flex max-h-[75vh] min-w-[260px] flex-1 flex-col rounded-xl border border-border bg-muted/40 p-4"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDrop(e, stage.id)}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{stage.label}</h3>
                <span className="rounded-full border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground">{columnCards.length}</span>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                {columnCards.length === 0 ? (
                  <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border/70 text-xs text-muted-foreground/80">
                    Drop roles here
                  </div>
                ) : null}
                {columnCards.map((card) => {
                  const chip = followUpState(card.nextFollowUpDate, card.status);
                  return (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, card.id)}
                      className="cursor-grab space-y-2 rounded-lg border border-border bg-card p-3 shadow-2xs transition-shadow hover:border-border/80 active:cursor-grabbing"
                    >
                      <Link href={`/applications/${card.id}`} className="block hover:underline">
                        <h4 className="text-sm font-medium text-foreground">{card.title}</h4>
                      </Link>
                      <p className="text-xs text-muted-foreground">{card.company}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded border border-border px-1.5 py-0.5 text-muted-foreground">{card.status}</span>
                        {typeof card.matchScore === "number" ? <span className="font-semibold text-[#EF6637]">{card.matchScore}% Match</span> : null}
                        {chip.kind !== "none" ? <span className={`rounded border px-1.5 py-0.5 ${CHIP_STYLES[chip.kind]}`}>{chip.label}</span> : null}
                      </div>
                      <div className="space-y-1.5 border-t border-border/50 pt-2">
                        <select
                          aria-label={`Move ${card.title} to another stage`}
                          value={card.stage}
                          onChange={(e) => moveTo(card.id, e.target.value as StageId)}
                          className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                        >
                          {STAGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                        </select>
                        <label className="flex items-center justify-between gap-2 whitespace-nowrap text-[11px] text-muted-foreground">
                          Follow-up
                          <input
                            type="date"
                            aria-label={`Follow-up date for ${card.title}`}
                            value={toDateInputValue(card.nextFollowUpDate)}
                            onChange={(e) => setFollowUp(card.id, e.target.value)}
                            className="w-32 rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default KanbanBoard;
