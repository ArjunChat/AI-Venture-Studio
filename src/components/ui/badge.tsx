import * as React from "react";
import { cn } from "@/lib/utils/cn";
import type { Tone } from "@/lib/domain/constants";

const tones: Record<Tone, string> = {
  neutral: "border-line-strong bg-surface-2 text-ink-muted",
  slate: "border-ink-subtle/30 bg-ink-subtle/10 text-ink-muted",
  blue: "border-blue/30 bg-blue/10 text-[#8db4ff]",
  violet: "border-violet/30 bg-violet/10 text-[#bba6ff]",
  gold: "border-gold/35 bg-gold/10 text-gold",
  green: "border-positive/30 bg-positive/10 text-positive",
  amber: "border-warning/30 bg-warning/10 text-warning",
  red: "border-danger/30 bg-danger/10 text-danger",
};

export function Badge({ tone = "neutral", className, dot, children }: { tone?: Tone; className?: string; dot?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4", tones[tone], className)}>
      {dot ? <span className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
