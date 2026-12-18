import "server-only";
import { getEnv } from "@/lib/config/env";
import { AnthropicAdapter } from "./adapters/anthropic";
import { OpenAiCompatibleAdapter } from "./adapters/openai-compatible";
import type { ProviderAdapter, ProviderKind } from "./types";

/**
 * Server-side provider registry. Credentials come only from the server
 * environment; they are never sent to the browser, stored in the database or
 * written to logs. Configuring a key does NOT authorize spending: every call
 * still passes the gateway's pre-flight, and the paid budget defaults to $0.
 */
export const PROVIDER_LABELS: Record<ProviderKind, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  openai_compatible: "OpenAI-compatible endpoint",
};

let override: Partial<Record<ProviderKind, ProviderAdapter>> | null = null;

/** Test hook: mocked adapters. Refused outside the test runner. */
export function setProviderAdaptersForTests(adapters: Partial<Record<ProviderKind, ProviderAdapter>> | null) {
  if (process.env.NODE_ENV !== "test") throw new Error("Provider adapters can only be replaced in tests");
  override = adapters;
}

export function providerAdapters(): Record<ProviderKind, ProviderAdapter> {
  const env = getEnv();
  const real: Record<ProviderKind, ProviderAdapter> = {
    openai: new OpenAiCompatibleAdapter({ kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: env.OPENAI_API_KEY ?? null }),
    anthropic: new AnthropicAdapter({ apiKey: env.ANTHROPIC_API_KEY ?? null }),
    openai_compatible: new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: env.OPENAI_COMPATIBLE_BASE_URL ?? "", apiKey: env.OPENAI_COMPATIBLE_API_KEY ?? null }),
  };
  return override ? { ...real, ...override } : real;
}

/** Connection status for the UI: configured or not, and the endpoint host (never the key). */
export function providerConnections() {
  const env = getEnv();
  const a = providerAdapters();
  const host = (u: string | undefined) => { try { return u ? new URL(u).host : null; } catch { return null; } };
  return (Object.keys(PROVIDER_LABELS) as ProviderKind[]).map((kind) => ({
    kind,
    label: PROVIDER_LABELS[kind],
    configured: a[kind].isConfigured(),
    endpoint: kind === "openai" ? "api.openai.com" : kind === "anthropic" ? "api.anthropic.com" : host(env.OPENAI_COMPATIBLE_BASE_URL),
  }));
}
