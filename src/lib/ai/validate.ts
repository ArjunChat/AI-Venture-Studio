/**
 * Structured-output validation (pure).
 *
 * Model output is untrusted input: it is parsed, validated against a zod
 * schema and rejected when it does not match. Nothing downstream ever reads
 * unvalidated model output. Tool calls are checked against the tools the
 * caller offered; a call to anything else is a permission violation.
 */
import { z } from "zod";
import type { ToolCallRequest } from "./types";

export type Validated<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Extracts the JSON object from a model's text (tolerates a fenced block or surrounding prose). */
export function extractJson(text: string): unknown {
  const t = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const candidates = [t, fenced?.[1]?.trim(), t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)].filter((s): s is string => !!s && s.length > 1);
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try the next form */
    }
  }
  throw new Error("The model output is not valid JSON");
}

export function validateJson<T>(schema: z.ZodType<T>, text: string): Validated<T> {
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch (e) {
    return { ok: false, errors: [(e as Error).message] };
  }
  const r = schema.safeParse(raw);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, errors: r.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
}

export interface ToolCallVerdict { call: ToolCallRequest; ok: boolean; reason: string }

/** Every requested tool must be one that was offered, with arguments matching its schema. */
export function validateToolCalls(calls: ToolCallRequest[], offered: Record<string, z.ZodType<unknown>>): ToolCallVerdict[] {
  return calls.map((call) => {
    const schema = offered[call.name];
    if (!schema) return { call, ok: false, reason: `Tool ${call.name || "(unnamed)"} was not offered to the model` };
    const r = schema.safeParse(call.arguments);
    return r.success ? { call, ok: true, reason: "ok" } : { call, ok: false, reason: `Invalid arguments for ${call.name}: ${r.error.issues[0]?.message ?? "invalid"}` };
  });
}

/** JSON Schema handed to providers for structured output. */
export function jsonSchemaOf(schema: z.ZodType<unknown>): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}
