/**
 * Market intelligence (pure, deterministic).
 *
 * Builds the market picture for one opportunity from published statistics:
 * the target industry, its size, the number of potential customers, growth,
 * size segments, federal spending, regulatory activity and fragmentation.
 *
 * Every figure is a `Fact`: a value with its basis and source, or null with
 * the reason it is unknown. Sums over several industry codes are reported
 * only when every code was published; a partial sum is never shown as total.
 */
import { SIZE_CLASSES, type CbpStatistic, type FederalSpend, type Provenance, type RegulatoryActivity, type SizeClassKey } from "./datasets";
import { mapSegment, type NaicsMapping } from "./naics";

export type FactLabel = "externally_sourced" | "deterministic" | "assumption" | "heuristic" | "unknown";
export interface Fact<T> { value: T | null; basis: string; label: FactLabel; sources: Provenance[] }
export const unknown = <T>(basis: string): Fact<T> => ({ value: null, basis, label: "unknown", sources: [] });
export const sourced = <T>(value: T, basis: string, sources: Provenance[]): Fact<T> => ({ value, basis, label: "externally_sourced", sources });

export interface Sourced<T> { value: T; provenance: Provenance }

export interface MarketInputs {
  segment: string | null;
  industry: string | null;
  /** A person's override of the serviceable size range (an assumption). */
  sizeOverride?: { min: number; max: number | null } | null;
  cbpCurrent: Map<string, Sourced<CbpStatistic>>;
  cbpPrior: Map<string, Sourced<CbpStatistic>>;
  titles: Record<string, string>;
  federal: Map<string, Sourced<FederalSpend>>;
  regulatory: Sourced<RegulatoryActivity> | null;
  signalTypes: { type: string; label: string; items: number }[];
  quotes: { quote: string; url: string; signals: string[] }[];
}

export interface MarketIntelligence {
  targetIndustry: { mapping: NaicsMapping | null; reason: string; codes: { code: string; title: string | null }[] };
  industrySize: { establishments: Fact<number>; employees: Fact<number>; annualPayrollUsd: Fact<number> };
  potentialCustomers: Fact<number> & { range: { min: number; max: number | null; classes: string[]; rationale: string } | null };
  customerSegments: Fact<{ label: string; establishments: number | null }[]>;
  growth: { establishmentsPct: Fact<number>; employeesPct: Fact<number>; period: string | null };
  existingExpenditure: { federalObligationsUsd: Fact<number>; privateSpend: Fact<number> };
  regulations: Fact<RegulatoryActivity>;
  fragmentation: Fact<{ shareUnder20: number; band: "highly_fragmented" | "fragmented" | "concentrated"; avgEmployees: number | null }>;
  technologyAdoption: Fact<number> & { mentions: number };
  operationalInefficiencies: { signal: string; items: number; quote: { text: string; url: string } | null }[];
  sources: Provenance[];
  gaps: string[];
}

const INEFFICIENCY = new Set(["manual_workflow", "inefficient_process", "fragmented_market", "too_expensive_or_complex"]);

const pct = (a: number, b: number) => Math.round(((a - b) / b) * 1000) / 10;

/** Sums a field across codes, or null when any code is missing or suppressed. */
function sumAll(codes: string[], m: Map<string, Sourced<CbpStatistic>>, pick: (s: CbpStatistic) => number | null): { value: number | null; missing: string[]; sources: Provenance[] } {
  let total = 0; const missing: string[] = []; const sources: Provenance[] = [];
  for (const c of codes) {
    const r = m.get(c); const v = r ? pick(r.value) : null;
    if (v == null) { missing.push(c); continue; }
    total += v; if (r && !sources.some((s) => s.url === r.provenance.url)) sources.push(r.provenance);
  }
  return { value: missing.length ? null : total, missing, sources };
}

export function classesFor(min: number, max: number | null): typeof SIZE_CLASSES[number][] {
  return SIZE_CLASSES.filter((s) => s.min >= min && (max == null || (s.max != null && s.max <= max)));
}

export function buildMarketIntelligence(i: MarketInputs): MarketIntelligence {
  const { mapping, reason } = mapSegment(i.segment, i.industry);
  const codes = mapping?.codes ?? [];
  const gaps: string[] = [];
  const all: Provenance[] = [];
  const add = (ps: Provenance[]) => { for (const p of ps) if (!all.some((a) => a.url === p.url)) all.push(p); };
  const codeLabel = codes.map((c) => (c === "total" ? "all sectors" : `NAICS ${c}`)).join(", ");

  const est = sumAll(codes, i.cbpCurrent, (s) => s.establishments);
  const emp = sumAll(codes, i.cbpCurrent, (s) => s.employees);
  const pay = sumAll(codes, i.cbpCurrent, (s) => s.annualPayrollUsd);
  add(est.sources);
  const vintage = est.sources[0]?.vintage ?? null;
  const why = (m: string[]) => m.length ? `not published for ${m.join(", ")}` : "";
  const industrySize = !mapping
    ? { establishments: unknown<number>(reason), employees: unknown<number>(reason), annualPayrollUsd: unknown<number>(reason) }
    : {
      establishments: est.value != null ? sourced(est.value, `Employer establishments in ${codeLabel}, County Business Patterns ${vintage}.`, est.sources) : unknown<number>(`Census data ${why(est.missing) || "not retrieved yet"}.`),
      employees: emp.value != null ? sourced(emp.value, `Paid employees (mid-March) in ${codeLabel}, CBP ${vintage}.`, emp.sources) : unknown<number>(`Employment ${why(emp.missing) || "not retrieved yet"}.`),
      annualPayrollUsd: pay.value != null ? sourced(pay.value, `Annual payroll in ${codeLabel}, CBP ${vintage}. Payroll is what these businesses pay staff, not what they spend on software.`, pay.sources) : unknown<number>(`Payroll ${why(pay.missing) || "not retrieved yet"}.`),
    };
  if (!mapping) gaps.push(`Potential customer count: ${reason}`);
  else if (est.value == null) gaps.push("County Business Patterns statistics have not been retrieved for the mapped industry.");

  // Potential customers: establishments in the serviceable size range.
  const size = i.sizeOverride ?? mapping?.serviceableSize ?? null;
  let potentialCustomers: MarketIntelligence["potentialCustomers"] = { ...unknown<number>(mapping ? "Census data not retrieved yet." : reason), range: null };
  if (mapping && size) {
    const classes = classesFor(size.min, size.max);
    const range = { min: size.min, max: size.max, classes: classes.map((c) => c.label), rationale: i.sizeOverride ? "Assumption set by a person." : mapping.serviceableSize.rationale };
    const n = sumAll(codes, i.cbpCurrent, (s) => { let t = 0; for (const c of classes) { const v = s.bySize[c.key as SizeClassKey]; if (v == null) return null; t += v; } return t; });
    potentialCustomers = n.value != null
      ? { ...sourced(n.value, `Establishments with ${size.min}–${size.max ?? "any number of"} employees in ${codeLabel} (CBP ${vintage}). Size range: ${range.rationale} Fit: ${mapping.fit}.`, n.sources), label: "externally_sourced", range }
      : { ...unknown<number>(`Size-class counts ${why(n.missing) || "not retrieved yet"}.`), range };
  }

  // Segments by size class (sum across codes).
  const segRows = SIZE_CLASSES.map((c) => ({ label: c.key === "n<5" ? c.label : `${c.label} employees`, establishments: sumAll(codes, i.cbpCurrent, (s) => s.bySize[c.key]).value }));
  const customerSegments: Fact<{ label: string; establishments: number | null }[]> = mapping && est.value != null
    ? sourced(segRows, `Establishments by employee-size class, CBP ${vintage}.`, est.sources) : unknown(mapping ? "Not retrieved yet." : reason);

  // Growth between the two vintages.
  const estPrior = sumAll(codes, i.cbpPrior, (s) => s.establishments);
  const empPrior = sumAll(codes, i.cbpPrior, (s) => s.employees);
  const priorVintage = estPrior.sources[0]?.vintage ?? null;
  add(estPrior.sources);
  const period = vintage && priorVintage ? `${priorVintage}→${vintage}` : null;
  const oneYear = "One-year change between two published vintages; not a trend, and Census noise can move small industries.";
  const growth = {
    establishmentsPct: est.value != null && estPrior.value ? sourced(pct(est.value, estPrior.value), `Change in establishments ${period}. ${oneYear}`, [...estPrior.sources, ...est.sources]) : unknown<number>(mapping ? "Needs two CBP vintages." : reason),
    employeesPct: emp.value != null && empPrior.value ? sourced(pct(emp.value, empPrior.value), `Change in employees ${period}. ${oneYear}`, [...empPrior.sources, ...emp.sources]) : unknown<number>(mapping ? "Needs two CBP vintages." : reason),
    period,
  };

  // Federal spending: sum over codes when every code has a record.
  const fedSum = (() => {
    if (!codes.length || codes.includes("total")) return null;
    let t = 0; const s: Provenance[] = [];
    for (const c of codes) { const r = i.federal.get(c); if (!r || r.value.obligationsUsd == null) return null; t += r.value.obligationsUsd; s.push(r.provenance); }
    return { t, s, fy: i.federal.get(codes[0])!.value.fiscalYear };
  })();
  if (fedSum) add(fedSum.s);
  const existingExpenditure = {
    federalObligationsUsd: fedSum ? sourced(fedSum.t, `Federal contract obligations to recipients in ${codeLabel}, FY${fedSum.fy} (USAspending.gov). Government purchases FROM this industry; not what these businesses spend.`, fedSum.s)
      : unknown<number>(codes.includes("total") ? "Not meaningful for all sectors." : mapping ? "Not retrieved yet." : reason),
    privateSpend: unknown<number>("No free public dataset measures what these businesses spend on this problem. It needs price evidence, competitor revenue or customer research."),
  };
  gaps.push("Private-sector spending on the problem is not measured by any connected public dataset.");

  const regulations: Fact<RegulatoryActivity> = i.regulatory
    ? sourced(i.regulatory.value, `${i.regulatory.value.documents ?? "?"} Federal Register rule, proposed rule or notice document(s) since ${i.regulatory.value.since} contain the phrase "${i.regulatory.value.phrase}". Documents are not obligations.`, [i.regulatory.provenance])
    : unknown("Federal Register activity not retrieved yet.");
  if (i.regulatory) add([i.regulatory.provenance]);

  // Fragmentation of the customer industry from the size distribution.
  let fragmentation: MarketIntelligence["fragmentation"] = unknown(mapping ? "Not retrieved yet." : reason);
  if (mapping && est.value) {
    const small = sumAll(codes, i.cbpCurrent, (s) => (s.bySize["n<5"] ?? NaN) + (s.bySize.n5_9 ?? NaN) + (s.bySize.n10_19 ?? NaN));
    if (small.value != null && Number.isFinite(small.value)) {
      const share = Math.round((small.value / est.value) * 1000) / 1000;
      const band = share >= 0.85 ? "highly_fragmented" : share >= 0.6 ? "fragmented" : "concentrated";
      fragmentation = sourced({ shareUnder20: share, band, avgEmployees: emp.value != null ? Math.round((emp.value / est.value) * 10) / 10 : null },
        `${Math.round(share * 100)}% of establishments have fewer than 20 employees (CBP ${vintage}). Rule: ≥85% highly fragmented, ≥60% fragmented, otherwise concentrated. Fragmented buyers are many and small: often underserved, but costly to reach one by one.`, est.sources);
    }
  }

  const tech = i.signalTypes.find((s) => s.type === "enabling_technology")?.items ?? 0;
  const technologyAdoption = { ...unknown<number>("No permitted free dataset on technology adoption is connected (the Census Annual Business Survey technology module is not)."), mentions: tech };
  gaps.push("Technology adoption among these customers is not measured.");

  const operationalInefficiencies = i.signalTypes.filter((s) => INEFFICIENCY.has(s.type)).map((s) => {
    const q = i.quotes.find((x) => x.signals.includes(s.type));
    return { signal: s.label, items: s.items, quote: q ? { text: q.quote, url: q.url } : null };
  });

  return {
    targetIndustry: { mapping, reason, codes: codes.map((c) => ({ code: c, title: c === "total" ? "All sectors" : i.titles[c] ?? null })) },
    industrySize, potentialCustomers, customerSegments, growth, existingExpenditure, regulations, fragmentation, technologyAdoption, operationalInefficiencies,
    sources: all, gaps,
  };
}
