/**
 * Stage E — customer validation programme (pure, deterministic).
 *
 * Builds, from a candidate's sourced intelligence and its Stage D assessment:
 *   - an ideal customer profile, each field labelled fact / assumption / unknown;
 *   - problem hypotheses (core problem, frequency, severity, workaround, cost,
 *     impact, alternatives, why current solutions fall short), each untested;
 *   - a 15–20 question, non-leading interview guide;
 *   - an interview template for structured capture.
 *
 * It prepares; it never contacts anyone. Running interviews needs an approved
 * experiment (external communication) and a person to hold them.
 */
import type { Assessment } from "@/lib/market/assessment";
import type { CandidateIntelligence } from "@/lib/discovery/candidates";

export type FieldBasis = "fact" | "assumption" | "unknown";
export interface IcpField { value: string | null; basis: FieldBasis; source: string | null; validateBy: string | null }

export interface IdealCustomerProfile {
  industry: IcpField;
  companySize: IcpField;
  geography: IcpField;
  buyerPersona: IcpField;
  decisionMaker: IcpField;
  endUser: IcpField;
  budgetOwner: IcpField;
  workflow: IcpField;
  purchasingProcess: IcpField;
  segments: { label: string; establishments: number | null; basis: FieldBasis; source: string | null }[];
}

export interface ProblemHypothesis {
  key: "core_problem" | "frequency" | "severity" | "workaround" | "cost" | "impact" | "alternatives" | "why_alternatives_fail";
  label: string;
  statement: string;
  basis: FieldBasis;
  evidence: string[];
  status: "untested";
  /** What an interview answer would have to say to support or refute it. */
  supportIf: string;
  refuteIf: string;
}

export type QuestionTopic = "context" | "current_behaviour" | "frequency" | "cost" | "spending" | "authority" | "urgency" | "alternatives" | "willingness_to_change" | "close";
export interface InterviewQuestion { n: number; topic: QuestionTopic; question: string; listenFor: string; tests: ProblemHypothesis["key"][] }

export interface TemplateField { key: string; label: string; kind: "date" | "text" | "longtext" | "choice" | "number" | "list"; options?: string[]; required: boolean; personal?: boolean }

export interface ValidationProgramme {
  version: number;
  icp: IdealCustomerProfile;
  hypotheses: ProblemHypothesis[];
  questions: InterviewQuestion[];
  template: TemplateField[];
  sampleSize: { target: number; minimumAccounts: number; rationale: string };
  rules: string[];
  generatedAt: string;
  basedOnAssessmentVersion: number | null;
}

export const PROGRAMME_VERSION = 1;

const f = (value: string | null, basis: FieldBasis, source: string | null = null, validateBy: string | null = null): IcpField =>
  ({ value: value ? value.slice(0, 400) : null, basis: value ? basis : "unknown", source, validateBy: validateBy ?? (basis === "fact" ? null : "Ask in interviews") });

/** Leading words that suggest an answer. The generated guide never contains them; the check is exported for tests. */
export const LEADING = /\b(wouldn'?t you|don'?t you (think|agree)|isn'?t it|how (much|badly) do you (hate|struggle)|would you (buy|pay for|use) (our|a|this)|love to|frustrating,? right|how great|you must)\b/i;

export function buildProgramme(c: CandidateIntelligence, a: Assessment | null, now: string): ValidationProgramme {
  const m = a?.market, d = a?.demand;
  const census = m?.sources.find((s) => s.dataset === "census_cbp");
  const cbpSrc = census ? `${census.label} (${census.vintage})` : null;
  const codes = m?.targetIndustry.codes ?? [];
  const range = m?.potentialCustomers.range ?? null;
  const roles = d?.buyerIdentity.roles ?? [];
  const topRole = roles[0]?.role ?? null;
  const workaround = d?.workarounds.named[0] ?? c.alternatives[0] ?? null;

  const icp: IdealCustomerProfile = {
    industry: codes.length
      ? f(`${codes.map((x) => `${x.title ?? "NAICS"} (${x.code})`).join(", ")}`, "assumption", cbpSrc, "Confirm that interviewees' businesses fall in these industries; the mapping from the problem to NAICS codes is a judgement.")
      : f(c.industryLabel, "assumption", "deterministic classification of public posts"),
    companySize: range ? f(`${range.min}${range.max ? `–${range.max}` : "+"} employees (${range.classes.join(", ")})`, "assumption", cbpSrc, `Range chosen as an assumption: ${range.rationale}`) : f(null, "unknown"),
    geography: m?.industrySize.establishments.value != null ? f("United States (the published statistics cover the US only)", "assumption", cbpSrc, "Other countries are not covered by this data.") : f(null, "unknown"),
    buyerPersona: topRole ? f(`${topRole} (${roles[0].mentions} public mention(s))`, "assumption", "named in public posts", "Ask who looks for and evaluates tools for this.") : f(null, "unknown"),
    decisionMaker: f(null, "unknown", null, "Ask who signs off a purchase of this size."),
    endUser: c.targetCustomer ? f(c.targetCustomer, "assumption", "deterministic extraction from public posts") : f(null, "unknown"),
    budgetOwner: f(null, "unknown", null, "Ask whose budget would pay and whether it already pays for something similar."),
    workflow: workaround ? f(`Currently handled with ${workaround}`, "assumption", "named in public posts", "Ask them to walk through the last time it happened.") : f(null, "unknown"),
    purchasingProcess: d?.purchaseProcess.quotes.length ? f(d.purchaseProcess.quotes[0].text, "assumption", d.purchaseProcess.quotes[0].url) : f(null, "unknown", null, "Ask how the last comparable tool was bought."),
    segments: (m?.customerSegments.value ?? []).slice(0, 6).map((s) => ({ label: s.label, establishments: s.establishments, basis: s.establishments != null ? "fact" as const : "unknown" as const, source: s.establishments != null ? cbpSrc : null })),
  };

  const quotes = (xs: { text: string; url: string }[] | undefined) => (xs ?? []).slice(0, 2).map((q) => `“${q.text.slice(0, 160)}” — ${q.url}`);
  const h = (key: ProblemHypothesis["key"], label: string, statement: string, ev: string[], supportIf: string, refuteIf: string): ProblemHypothesis =>
    ({ key, label, statement, basis: ev.length ? "assumption" : "unknown", evidence: ev, status: "untested", supportIf, refuteIf });
  const who = c.targetCustomer ?? "the target customer";
  const hypotheses: ProblemHypothesis[] = [
    h("core_problem", "Core problem", c.problemStatement, (c.supportingEvidence ?? []).slice(0, 2).map((e) => `“${e.quote.slice(0, 160)}” — ${e.url}`),
      "Unprompted, they describe this problem when asked about their workflow.", "They do not mention it, or describe it as solved or minor."),
    h("frequency", "Frequency", `${who} meet this problem at least weekly.`, d?.frequency.mentions ? [`${d.frequency.mentions} public mention(s); frequency of occurrence is not stated in them.`] : [],
      "The last occurrence was within the past two weeks.", "The last occurrence was months ago or they cannot recall it."),
    h("severity", "Severity", `When it happens it costs ${who} hours or money, not minutes.`, quotes(d?.severity.quotes),
      "They name a concrete consequence (time, money, a lost customer, a compliance risk).", "The consequences they name are minor inconveniences."),
    h("workaround", "Current workaround", workaround ? `They currently work around it with ${workaround}.` : "They currently work around it manually.", quotes(d?.workarounds.quotes),
      "They describe a workaround that takes recurring effort.", "No workaround exists because the problem is not felt, or an existing tool solves it."),
    h("cost", "Cost of the problem", "The problem costs more per year than a tool to solve it would.", d?.currentExpenditure.pricePoints.length ? [`${d.currentExpenditure.pricePoints.length} published price(s) for alternatives.`] : [],
      "Their estimate of time or money lost exceeds the price range under consideration.", "The cost they estimate is lower than any plausible price."),
    h("impact", "Business impact", "Solving it would change something they measure (revenue, cash, compliance, staff time).", [],
      "They connect it to a number they track.", "They cannot connect it to anything they track."),
    h("alternatives", "Alternatives", c.alternatives.length ? `They have considered or use: ${c.alternatives.slice(0, 4).join(", ")}.` : "They have considered other tools or services.", c.alternatives.length ? ["named in public posts"] : [],
      "They have looked for, tried or bought an alternative.", "They have never looked for a solution."),
    h("why_alternatives_fail", "Why current solutions fall short", "Existing tools are too expensive, too complex or do not fit the workflow.", (a?.landscape.direct ?? []).flatMap((x) => x.complaints.slice(0, 1).map((y) => `${x.name}: “${y.text.slice(0, 140)}”${y.url ? ` — ${y.url}` : ""}`)).slice(0, 3),
      "They name a specific shortcoming of what they tried.", "They are satisfied with what they use."),
  ];

  const p = c.problemStatement.split(/[.;]/)[0].toLowerCase().replace(/^\s*/, "");
  const area = p.length > 90 ? "this part of your work" : p;
  const qs: Omit<InterviewQuestion, "n">[] = [
    { topic: "context", question: "What is your role, and what does a typical week involve?", listenFor: "Role, team size, who they report to.", tests: [] },
    { topic: "context", question: `Walk me through how ${area} is handled today, from start to finish.`, listenFor: "Steps, people, tools; where they hesitate.", tests: ["core_problem", "workaround"] },
    { topic: "current_behaviour", question: "Tell me about the last time this came up. What happened?", listenFor: "A specific, recent story — not a generalisation.", tests: ["core_problem", "frequency"] },
    { topic: "frequency", question: "How often does that happen?", listenFor: "A count per week or month.", tests: ["frequency"] },
    { topic: "cost", question: "What did that last occurrence cost you, in time or money?", listenFor: "Hours, staff, fees, penalties, delays.", tests: ["severity", "cost"] },
    { topic: "current_behaviour", question: "What tools, people or services do you use for it today?", listenFor: "Spreadsheets, software, outsourcing, nothing.", tests: ["workaround", "alternatives"] },
    { topic: "spending", question: "What do you currently spend on those, per month or per year?", listenFor: "A number, or who would know it.", tests: ["cost"] },
    { topic: "alternatives", question: "What else have you tried or looked at? What happened?", listenFor: "Named products and why they stopped or never started.", tests: ["alternatives", "why_alternatives_fail"] },
    { topic: "alternatives", question: "What, if anything, do you dislike about how it works now?", listenFor: "Unprompted complaints; their intensity.", tests: ["why_alternatives_fail", "severity"] },
    { topic: "urgency", question: "Where does fixing this sit among your priorities this year?", listenFor: "Ranking relative to other projects.", tests: ["impact"] },
    { topic: "urgency", question: "What happens if nothing changes over the next twelve months?", listenFor: "Consequences, deadlines, regulatory dates.", tests: ["impact", "severity"] },
    { topic: "authority", question: "If you wanted to change how this is done, who else would be involved?", listenFor: "Decision-maker, influencers, IT, compliance.", tests: [] },
    { topic: "authority", question: "Who would approve spending on it, and from which budget?", listenFor: "Budget owner; whether a budget line exists.", tests: ["cost"] },
    { topic: "authority", question: "How did you buy the last tool or service of this kind?", listenFor: "Trial, procurement, security review, contract length.", tests: [] },
    { topic: "willingness_to_change", question: "What would a solution have to do for you to switch from what you use now?", listenFor: "Switching criteria; integrations; migration effort.", tests: ["why_alternatives_fail"] },
    { topic: "willingness_to_change", question: "What would stop you from changing, even if something better existed?", listenFor: "Switching costs, contracts, habit, risk.", tests: ["alternatives"] },
    { topic: "spending", question: "How do you decide whether a tool like this is worth its price?", listenFor: "ROI logic, comparable spend, price anchors — not a quote for our product.", tests: ["cost"] },
    { topic: "close", question: "Is there anything about this I should have asked but did not?", listenFor: "Problems we have not considered.", tests: [] },
    { topic: "close", question: "Who else deals with this that I could learn from?", listenFor: "Referrals (record only with their consent).", tests: [] },
  ];
  const questions = qs.map((q, n) => ({ ...q, n: n + 1 }));

  const template: TemplateField[] = [
    { key: "interviewDate", label: "Interview date", kind: "date", required: true },
    { key: "segment", label: "Customer segment", kind: "text", required: false },
    { key: "intervieweeRole", label: "Interviewee role", kind: "text", required: true },
    { key: "accountLabel", label: "Account label (pseudonymous, e.g. Clinic A)", kind: "text", required: true },
    { key: "companySize", label: "Company size", kind: "text", required: false },
    { key: "problemConfirmed", label: "Problem confirmation", kind: "choice", options: ["confirmed", "partially", "not_confirmed", "unclear"], required: true },
    { key: "frequency", label: "How often it happens", kind: "choice", options: ["daily", "weekly", "monthly", "rarely", "unknown"], required: true },
    { key: "currentSolution", label: "Current solution", kind: "longtext", required: false },
    { key: "existingSpendUsdPerYear", label: "Existing spend (USD per year)", kind: "number", required: false },
    { key: "problemCostUsdPerYear", label: "Estimated cost of the problem (USD per year)", kind: "number", required: false },
    { key: "urgency", label: "Urgency", kind: "choice", options: ["high", "medium", "low", "none", "unknown"], required: true },
    { key: "budget", label: "Budget", kind: "choice", options: ["has_budget", "no_budget", "unknown"], required: true },
    { key: "authority", label: "Purchasing authority", kind: "choice", options: ["decision_maker", "influencer", "end_user", "none", "unknown"], required: true },
    { key: "objections", label: "Objections (one per line)", kind: "list", required: false },
    { key: "statements", label: "Verbatim statements (one per line)", kind: "list", required: false },
    { key: "followUp", label: "Follow-up action", kind: "text", required: false },
    { key: "attachments", label: "Attachments (label | https link, one per line)", kind: "list", required: false },
    { key: "contactName", label: "Contact name (admin-only, optional)", kind: "text", required: false, personal: true },
    { key: "contactEmail", label: "Contact email (admin-only, optional)", kind: "text", required: false, personal: true },
    { key: "organizationName", label: "Organization name (admin-only, optional)", kind: "text", required: false, personal: true },
  ];

  return {
    version: PROGRAMME_VERSION, icp, hypotheses, questions, template,
    sampleSize: { target: 12, minimumAccounts: 8, rationale: "Eight to twelve interviews across at least eight different accounts in one segment usually show whether a problem pattern repeats; fewer is anecdote. Interviews at one account count once." },
    rules: [
      "Ask about past behaviour, not hypothetical futures; never pitch or describe the product during discovery.",
      "Do not ask whether they would buy or how much they would pay for our product: stated intent is not evidence of purchase.",
      "Record verbatim statements; separate what they said from your interpretation.",
      "Contacting anyone needs an approved experiment. Personal details are optional, admin-only, and need the person's consent.",
    ],
    generatedAt: now, basedOnAssessmentVersion: a?.version ?? null,
  };
}
