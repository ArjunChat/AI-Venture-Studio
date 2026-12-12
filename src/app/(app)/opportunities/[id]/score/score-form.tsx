"use client";

import { useActionState, useState } from "react";
import { Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, type ClientActionState } from "@/components/forms/form-kit";
import { EvidenceStatusBadge } from "@/components/status";
import { CONFIDENCE_LEVELS } from "@/lib/domain/constants";
import { cn } from "@/lib/utils/cn";

interface Dim { id: string; name: string; description: string | null; scoringGuidance: string | null; weight: number }
interface Existing { score: number; confidence: string; rationale: string | null; evidenceIds: string[] }
interface Ev { id: string; title: string; evidenceStatus: string }

export function ScoreForm({ action, dimensions, existing, evidence }: {
  action: (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
  dimensions: Dim[];
  existing: Record<string, Existing>;
  evidence: Ev[];
}) {
  const [state, formAction] = useActionState(action, {});
  const [scores, setScores] = useState<Record<string, string>>(
    Object.fromEntries(dimensions.map((d) => [d.id, existing[d.id] ? String(existing[d.id].score) : ""])),
  );
  const scored = dimensions.filter((d) => scores[d.id]);
  const totalW = scored.reduce((s, d) => s + d.weight, 0);
  const preview = scored.length ? scored.reduce((s, d) => s + Number(scores[d.id]) * d.weight, 0) / totalW : null;

  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-canvas/90 px-4 py-3 backdrop-blur">
        <div className="text-sm">
          <span className="text-ink-subtle">Weighted preview </span>
          <span className="tabular font-semibold text-ink">{preview == null ? "—" : preview.toFixed(1)}</span>
          <span className="text-xs text-ink-subtle"> /10 · {scored.length}/{dimensions.length} scored</span>
        </div>
        <p className="text-xs text-ink-subtle">Leave a dimension blank to keep it unscored. Clearing an existing score removes it.</p>
        <SubmitButton className="ml-auto">Save scores</SubmitButton>
      </div>
      {dimensions.map((d) => {
        const ex = existing[d.id];
        const fieldErr = state.fieldErrors?.[d.id];
        return (
          <fieldset key={d.id} className={cn("rounded-[var(--radius-card)] border border-line bg-surface/60 p-4", fieldErr && "border-danger/60")}>
            <legend className="sr-only">{d.name}</legend>
            <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
              <div>
                <p className="font-medium text-ink">{d.name} <span className="ml-1 text-[11px] font-normal text-ink-subtle tabular">×{d.weight}</span></p>
                {d.description ? <p className="mt-1 text-xs text-ink-muted">{d.description}</p> : null}
                {d.scoringGuidance ? <p className="mt-1 text-[11px] text-ink-subtle">{d.scoringGuidance}</p> : null}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-ink-subtle">Score (1–10)
                    <Select name={`score_${d.id}`} value={scores[d.id]} onChange={(e) => setScores({ ...scores, [d.id]: e.target.value })} className="mt-1 h-9">
                      <option value="">Unscored</option>
                      {Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                  </label>
                  <label className="text-[11px] text-ink-subtle">Confidence
                    <Select name={`confidence_${d.id}`} defaultValue={ex?.confidence ?? "medium"} className="mt-1 h-9">
                      {CONFIDENCE_LEVELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </Select>
                  </label>
                </div>
                {fieldErr ? <p className="mt-2 text-xs text-danger">{fieldErr.join(" ")}</p> : null}
              </div>
              <div className="space-y-3">
                <label className="block text-[11px] text-ink-subtle">Rationale
                  <Textarea name={`rationale_${d.id}`} rows={2} defaultValue={ex?.rationale ?? ""} placeholder="Why this score? Reference the evidence, and say what is still assumed." className="mt-1" />
                </label>
                <div>
                  <p className="text-[11px] text-ink-subtle">Supporting evidence</p>
                  {evidence.length === 0 ? (
                    <p className="mt-1 text-xs text-ink-subtle">No evidence recorded for this opportunity — this score will be flagged as unsupported.</p>
                  ) : (
                    <div className="mt-1 flex max-h-36 flex-col gap-1 overflow-y-auto">
                      {evidence.map((e) => (
                        <label key={e.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-xs text-ink-muted hover:bg-surface-2/50">
                          <input type="checkbox" name={`evidence_${d.id}`} value={e.id} defaultChecked={ex?.evidenceIds.includes(e.id)} className="accent-[var(--color-blue)]" />
                          <span className="truncate">{e.title}</span>
                          <EvidenceStatusBadge value={e.evidenceStatus} className="ml-auto shrink-0" />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </fieldset>
        );
      })}
      <div className="flex justify-end"><SubmitButton>Save scores</SubmitButton></div>
    </form>
  );
}
