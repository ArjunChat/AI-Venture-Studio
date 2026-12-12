import * as React from "react";
import { cn } from "@/lib/utils/cn";

const control =
  "w-full rounded-lg border border-line-strong bg-canvas/60 px-3 text-sm text-ink placeholder:text-ink-subtle/70 transition-colors hover:border-ink-subtle/50 focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/20 disabled:opacity-50 aria-[invalid=true]:border-danger/70";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-9", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, "min-h-24 py-2 leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(control, "h-9 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2394a0b8%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:12px] bg-[right_0.75rem_center] bg-no-repeat pr-8", className)} {...props}>
      {children}
    </select>
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-xs font-medium text-ink-muted", className)} {...props} />;
}

export function Field({
  label, htmlFor, error, hint, className, children, required,
}: { label: string; htmlFor: string; error?: string[] | string; hint?: React.ReactNode; className?: string; children: React.ReactNode; required?: boolean }) {
  const msg = Array.isArray(error) ? error[0] : error;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required ? <span className="ml-0.5 text-gold">*</span> : null}
      </Label>
      {children}
      {msg ? <p className="text-xs text-danger" role="alert">{msg}</p> : hint ? <p className="text-xs text-ink-subtle">{hint}</p> : null}
    </div>
  );
}

export function Checkbox({ label, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm text-ink", className)}>
      <input type="checkbox" className="mt-0.5 size-4 rounded border-line-strong bg-canvas accent-[#4f8cff]" {...props} />
      <span>{label}</span>
    </label>
  );
}
