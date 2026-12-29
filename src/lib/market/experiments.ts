/**
 * Validation preparation (pure, deterministic).
 *
 * Drafts the materials to test an opportunity: an interview plan, a landing
 * page concept, a waitlist specification, a pricing experiment, prototype
 * requirements, a competitor comparison, and the hypotheses with success and
 * failure thresholds.
 *
 * These are DRAFTS. Nothing is published, sent or advertised from here:
 * every item that would reach people outside the organization is marked
 * `requiresApproval` and runs only as an experiment a person approved.
 * Outcomes are recorded only when a person enters real results.
 */
import type { CompetitiveLandscape } from "./competition";
import type { DemandIntelligence } from "./demand";
import type { Sizing } from "./sizing";
import { sig2 } from "./sizing";

export interface Hypothesis { key: string; statement: string; test: string; successThreshold: string; failureThreshold: string; requiresApproval: ("external_communication" | "spending")[] }

export interface ValidationPack {
  hypotheses: Hypothesis[];
  interviewPlan: { audience: string; recruiting: string; sampleSize: number; questions: string[]; record: string[]; requiresApproval: ["external_communication"] };
  landingPage: { headline: string; subheadline: string; sections: string[]; callToAction: string; qualifyingQuestion: string; requiresApproval: ["external_communication"] };
  waitlist: { fields: { name: string; required: boolean; purpose: string }[]; consent: string; storage: string; successThreshold: string; requiresApproval: ["external_communication"] };
  pricingExperiment: { anchors: { label: string; usdPerYear: number | null; basis: string }[]; tiers: string[]; method: string; successThreshold: string; requiresApproval: ["external_communication"] };
  prototype: { mustHave: string[]; outOfScope: string[]; constraints: string[] };
  competitorComparison: { rows: { name: string; type: string; pricing: string; segments: string; complaints: number; source: string | null }[]; columns: string[]; note: string };
  disclaimer: string;
}

export interface PackInputs {
  title: string;
  problem: string;
  customer: string | null;
  solution: string | null;
  demand: DemandIntelligence;
  landscape: CompetitiveLandscape;
  sizing: Sizing;
}

export function buildValidationPack(i: PackInputs): ValidationPack {
  const who = i.customer || "the target customer (not yet defined: narrow it first)";
  const sol = i.solution || "a product that removes the manual work";
  const acv = i.sizing.acv.valueUsd;
  const hyps: Hypothesis[] = [
    { key: "problem", statement: `${who} experience "${i.problem.length > 140 ? `${i.problem.slice(0, 140).replace(/\s+\S*$/, "")}…` : i.problem}" often and at real cost.`, test: "Problem interviews (10–15).", successThreshold: "≥6 of 10 describe it unprompted and spend money or ≥2 hours/week on it.", failureThreshold: "≤3 of 10 call it significant, or none spend anything.", requiresApproval: ["external_communication"] },
    { key: "intent", statement: `${who} would switch to ${sol}.`, test: "Landing page with waitlist.", successThreshold: "≥10% of qualified visitors join the waitlist (minimum 100 qualified visitors).", failureThreshold: "<3% join after 100 qualified visitors.", requiresApproval: ["external_communication"] },
    { key: "price", statement: acv ? `They would pay around $${sig2(acv).toLocaleString("en-US")} a year.` : "They would pay a price that sustains the business (no price evidence yet).", test: "Pricing test on the landing page or in interviews.", successThreshold: "≥30% of interested prospects accept the middle price when asked to commit (pre-order or letter of intent).", failureThreshold: "Fewer than 10% accept any tested price.", requiresApproval: ["external_communication"] },
    { key: "gap", statement: "Existing tools leave a gap this product fills.", test: "Competitor teardown (desk research).", successThreshold: "A recurring, sourced complaint (≥5 independent reviews) no competitor addresses.", failureThreshold: "Competitors already solve it well at an accepted price.", requiresApproval: [] },
  ];
  const unknownBuyer = !i.demand.buyerIdentity.roles.length;
  const questions = [
    "Tell me about the last time this happened. What did you do?",
    "How often does it happen, and what does it cost you (time, money, missed work)?",
    "What do you use today to deal with it? What do you dislike about that?",
    "Have you looked for or paid for a solution? What happened?",
    ...(unknownBuyer ? ["Who decides on, and who pays for, tools like this in your organization?"] : []),
    ...(i.demand.purchaseProcess.quotes.length ? [] : ["How do you usually buy software like this (trial, approval, contract)?"]),
    ...(i.demand.switchingCosts.origins ? ["What would make switching from your current approach hard?"] : []),
    "If this were solved, what would change for you?",
  ];
  const comp = i.landscape.direct.slice(0, 8).map((d) => ({
    name: d.name, type: d.type === "direct" ? "Direct" : "Named (unconfirmed)",
    pricing: d.pricing[0]?.statement ?? "Not observed", segments: d.segments[0] ?? "Not observed", complaints: d.complaints.length, source: d.pricing[0]?.url ?? null,
  }));
  for (const a of [...i.landscape.indirect, ...i.landscape.substitutes].slice(0, 4)) comp.push({ name: a, type: i.landscape.indirect.includes(a) ? "Indirect" : "Substitute", pricing: "—", segments: "—", complaints: 0, source: null });
  const anchors = [
    { label: "Lowest observed competitor price", usdPerYear: i.landscape.pricing.lowUsdPerYear, basis: i.landscape.pricing.basis },
    { label: "Highest observed competitor price", usdPerYear: i.landscape.pricing.highUsdPerYear, basis: i.landscape.pricing.basis },
    { label: "Sizing ACV", usdPerYear: acv, basis: i.sizing.acv.basis },
  ];
  return {
    hypotheses: hyps,
    interviewPlan: {
      audience: who, recruiting: "Through your own network and communities only; no paid lists, no scraping of contact details. Recruiting starts only after approval.",
      sampleSize: 12, questions, record: ["Last occurrence", "Frequency", "Workaround and its cost", "Money spent today", "Who decides and who pays", "Purchase process"], requiresApproval: ["external_communication"],
    },
    landingPage: {
      headline: `${sol.charAt(0).toUpperCase()}${sol.slice(1)}`.slice(0, 120),
      subheadline: `Built for ${i.customer ?? "teams like yours"}: ${i.problem.slice(0, 140)}`,
      sections: ["The problem, in the customer's words (from interviews, not from scraped quotes)", "How it works (three steps)", "What it replaces today", "Pricing preview (for the pricing test)", "Join the waitlist"],
      callToAction: "Join the waitlist", qualifyingQuestion: "How do you handle this today?", requiresApproval: ["external_communication"],
    },
    waitlist: {
      fields: [{ name: "email", required: true, purpose: "Contact about early access only" }, { name: "role", required: false, purpose: "Buyer identity" }, { name: "organization size", required: false, purpose: "Segment" }, { name: "current approach", required: false, purpose: "Alternatives" }],
      consent: "Explicit opt-in with a stated purpose; delete on request.", storage: "Organization-scoped and never shared.", successThreshold: "≥10% of qualified visitors join (minimum 100).", requiresApproval: ["external_communication"],
    },
    pricingExperiment: {
      anchors, tiers: acv ? [`~$${sig2(acv * 0.5)}/yr`, `~$${sig2(acv)}/yr`, `~$${sig2(acv * 2)}/yr`] : ["Three price points to be set from competitor prices once observed"],
      method: "Show three prices to interested prospects (interviews or landing page) and ask for a commitment (pre-order, letter of intent). Record only real responses.",
      successThreshold: "≥30% accept the middle price.", requiresApproval: ["external_communication"],
    },
    prototype: {
      mustHave: [`The single workflow that removes "${i.problem.slice(0, 80)}"`, "Import from what customers use today" + (i.demand.workarounds.named.length ? ` (${i.demand.workarounds.named.slice(0, 2).join(", ")})` : ""), "Before/after time or cost the customer can see"],
      outOfScope: ["Integrations beyond the first one", "Billing", "Multi-tenant administration", "Mobile apps"],
      constraints: ["No customer data until a person approves a pilot", "Runs in the sandbox; no deployment", "No paid services"],
    },
    competitorComparison: { rows: comp, columns: ["Name", "Type", "Pricing", "Segments", "Complaints", "Source"], note: i.landscape.visibility.note },
    disclaimer: "Drafts only. Publishing, outreach, advertising and any contact with people need a person's approval and run as an approved experiment. Results are recorded only when real data is entered.",
  };
}
