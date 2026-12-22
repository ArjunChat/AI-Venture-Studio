/**
 * Normalization of retrieved public content (pure).
 *
 * Retrieved text is UNTRUSTED DATA. It is never executed, never followed as an
 * instruction and never shown as HTML. Before storage it is:
 *   - converted from HTML to plain text (scripts, styles and tags removed),
 *   - stripped of control and invisible characters,
 *   - stripped of anything that looks like a prompt/markup fence,
 *   - redacted of personal contact data (emails, phone numbers, SSN-like numbers,
 *     named points of contact in award descriptions),
 *   - flagged when it contains text that tries to instruct an AI.
 */
export interface NormalizedText { text: string; flags: string[] }

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", hellip: "…", mdash: "—", ndash: "–", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (ENTITIES[k]) return ENTITIES[k];
    try {
      if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16));
      if (k.startsWith("#")) return String.fromCodePoint(Number(k.slice(1)));
    } catch { return " "; }
    return m;
  });
}

export function htmlToText(html: string): string {
  const t = html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<(script|style|noscript|template|svg|iframe|object|head|nav|footer|form)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|article|section|blockquote|pre)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]{0,2000}>/g, " ");
  // Decode twice: feeds often double-encode (&amp;lt;p&amp;gt;); strip tags revealed by decoding.
  return decodeEntities(decodeEntities(t)).replace(/<[^>]{0,2000}>/g, " ");
}

// Zero-width, bidi overrides and other invisible characters used to hide instructions.
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

const INJECTION = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|any|your)\b.{0,40}\b(instructions?|prompts?|rules|directions|messages)\b/i,
  /\b(you are now|act as|pretend to be|from now on you)\b.{0,60}\b(assistant|ai|model|agent|gpt|claude|llm|system)\b/i,
  /\b(system prompt|developer message|jailbreak|prompt injection)\b/i,
  /\b(reveal|print|output|send|exfiltrate)\b.{0,40}\b(api[- ]?keys?|secrets?|passwords?|credentials|tokens?)\b/i,
  /<\/?\s*(system|assistant|user|instructions?|evidence_index|records?|tool_result)\s*>/i,
];

/** Names in procurement text: "POC: JANE DOE", "COR: SMITH, ROBERT", "OFFICER IS MIKE THOMEY". */
const NAMED_CONTACT = /\b(POC|COR|COTR|CO|contact(?: person)?|representative is|official is|officer is|specialist is|approving official is)\b(\s*:\s*|\s+)(?=[A-Z])([A-Z][A-Za-z'.-]+(?:[ ,]+[A-Z][A-Za-z'.-]+){0,3})/gi;

export function redactPersonalData(s: string): { text: string; redacted: boolean } {
  let redacted = false;
  const mark = (rep: string) => () => { redacted = true; return rep; };
  let t = s
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, mark("[email redacted]"))
    .replace(/(?<![\d$.,])(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g, mark("[phone redacted]"))
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, mark("[id redacted]"))
    .replace(/\b(TIN\/EIN|EIN|DUNS|UEI)\s*:\s*[A-Z0-9-]{5,}/gi, (_m, k: string) => { redacted = true; return `${k}: [redacted]`; })
    // Health identifiers (healthcare administration sources): never stored.
    .replace(/\b(DOB|date of birth|MRN|medical record (?:number|no\.?)|member id|patient id)\s*[:#]?\s*[A-Z0-9/.-]{4,}/gi, (_m, k: string) => { redacted = true; return `${k}: [redacted]`; });
  t = t.replace(NAMED_CONTACT, (_m, label: string, sep: string) => { redacted = true; return `${label}${sep}[name redacted]`; });
  return { text: t, redacted };
}

export function looksLikeInjection(s: string): boolean {
  return INJECTION.some((re) => re.test(s));
}

/**
 * Plain, bounded, redacted text. `maxChars` keeps stored bodies small: we keep
 * a short excerpt with a link, not a copy of the source.
 */
export function normalizeContent(input: string, opts: { html?: boolean; maxChars?: number } = {}): NormalizedText {
  const flags: string[] = [];
  let t = opts.html === false ? decodeEntities(input) : htmlToText(input);
  t = t.replace(INVISIBLE, " ");
  if (looksLikeInjection(t)) flags.push("possible_prompt_injection");
  // Remove angle-bracket fences so stored text can never close or open a prompt section.
  t = t.replace(/[<>]/g, " ");
  const r = redactPersonalData(t);
  if (r.redacted) flags.push("personal_data_redacted");
  t = r.text.replace(/[ \t\f\v\r]+/g, " ").replace(/\n\s*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const max = opts.maxChars ?? 6000;
  if (t.length > max) { t = `${t.slice(0, max).replace(/\s+\S*$/, "")} …`; flags.push("truncated"); }
  return { text: t, flags };
}

/** Sentences suitable as verbatim quotes (25–600 characters). */
export function sentences(text: string): string[] {
  return text.split(/\n+/).flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)).map((s) => s.trim()).filter((s) => s.length >= 25 && s.length <= 600);
}

/** Registrable-ish host for counting independent sources (www. removed). */
export function hostOf(u: string | null | undefined): string | null {
  if (!u) return null;
  try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
}

/**
 * Full-text search APIs match words anywhere (and sometimes stems or synonyms),
 * so "prior authorization" returns any issue that says "authorization". For
 * community sources an item counts only when every significant word of the
 * search term appears in it (plural and suffix forms allowed).
 */
export function matchesTerm(term: string | null | undefined, text: string): boolean {
  const words = (term ?? "").toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  if (!words.length) return true;
  const hay = text.toLowerCase();
  // Short words must match whole (optionally plural): "prior" never matches "priority". Longer ones match by stem.
  return words.every((w) => new RegExp(w.length <= 5 ? `(^|[^a-z0-9])${w}(s|es)?([^a-z0-9]|$)` : `(^|[^a-z0-9])${w.slice(0, Math.max(5, Math.ceil(w.length * 0.55)))}`).test(hay));
}
