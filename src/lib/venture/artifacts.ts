/**
 * Safe handling of generated project artifacts.
 *
 * Artifacts are text files stored in the database, never written to disk or
 * executed by VentureOS. Paths are validated (no absolute paths, traversal,
 * backslashes or hidden directories other than an allow-listed few), sizes are
 * capped, and every artifact is scanned for secret-shaped content before it is
 * stored. A finding blocks storage: generated artifacts must never carry
 * credentials.
 */
import { createHash } from "node:crypto";

export const MAX_ARTIFACT_BYTES = 200_000;
export const MAX_ARTIFACTS_PER_BUILD = 200;
const ALLOWED_DOTFILES = new Set([".env.example", ".gitignore", ".editorconfig"]);
const ALLOWED_EXT = /\.(md|sql|json|ya?ml|feature|txt|ts|tsx|js|py|example|gitignore|editorconfig)$/;

export function validateArtifactPath(path: string): string | null {
  if (typeof path !== "string" || !path) return "Path is empty";
  if (path.length > 200) return "Path is too long";
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return "Absolute paths are not allowed";
  if (path.includes("\\")) return "Backslashes are not allowed";
  if (!/^[A-Za-z0-9._\/-]+$/.test(path)) return "Only letters, digits, '.', '_', '-' and '/' are allowed";
  const parts = path.split("/");
  if (parts.some((p) => p === "")) return "Empty path segment";
  if (parts.some((p) => p === "." || p === "..")) return "Relative segments ('.' or '..') are not allowed";
  for (const p of parts) if (p.startsWith(".") && !(p === parts[parts.length - 1] && ALLOWED_DOTFILES.has(p))) return `Hidden path segment '${p}' is not allowed`;
  if (!ALLOWED_EXT.test(path)) return "File type is not allowed (text files only)";
  return null;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function byteLength(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

export interface SecretFinding {
  rule: string;
  line: number;
  /** A redacted preview: never the secret itself. */
  preview: string;
}

/** Secret-shaped patterns. Conservative: a false positive blocks storage and is reported. */
const SECRET_RULES: { rule: string; re: RegExp }[] = [
  { rule: "private_key", re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { rule: "openai_style_key", re: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/ },
  { rule: "anthropic_key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { rule: "aws_access_key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { rule: "github_token", re: /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}/ },
  { rule: "slack_token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { rule: "stripe_key", re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/ },
  { rule: "jwt", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { rule: "connection_string_password", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]{3,}@/i },
  { rule: "password_assignment", re: /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|client[_-]?secret)\b\s*[:=]\s*["']?(?!process\.env|env\(|\$\{|<)[^\s"'#,;)]{6,}/i },
];

export function scanForSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const { rule, re } of SECRET_RULES) {
      const m = re.exec(line);
      if (m) findings.push({ rule, line: i + 1, preview: redact(m[0]) });
    }
  });
  return findings;
}

/** Replaces every secret-shaped match with a marker. Returns the text and how many matches were replaced. */
export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  let out = text;
  for (const { rule, re } of SECRET_RULES) {
    out = out.replace(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`), () => { count++; return `[REDACTED ${rule}]`; });
  }
  return { text: out, count };
}

function redact(s: string): string {
  return s.length <= 6 ? "[redacted]" : `${s.slice(0, 4)}…[redacted ${s.length - 4} chars]`;
}

export interface ArtifactInput {
  path: string;
  content: string;
  kind: ArtifactKind;
  /** Requirement or task ids this artifact implements or documents. */
  traces?: string[];
}
export const ARTIFACT_KINDS = ["plan", "migration", "api_spec", "test_spec", "instructions", "config_template", "code", "report"] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export interface CheckedArtifact extends ArtifactInput {
  sha256: string;
  bytes: number;
  scan: { status: "clean" | "blocked"; findings: SecretFinding[] };
  pathError: string | null;
}

export function checkArtifact(a: ArtifactInput): CheckedArtifact {
  const pathError = validateArtifactPath(a.path);
  const bytes = byteLength(a.content);
  const findings = scanForSecrets(a.content);
  const sizeError = bytes > MAX_ARTIFACT_BYTES ? `File exceeds ${MAX_ARTIFACT_BYTES} bytes` : null;
  return {
    ...a,
    sha256: sha256(a.content),
    bytes,
    scan: { status: findings.length ? "blocked" : "clean", findings },
    pathError: pathError ?? sizeError,
  };
}
