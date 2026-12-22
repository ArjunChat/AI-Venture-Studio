/**
 * Customer segment → NAICS industry mapping (pure).
 *
 * To count potential customers we need to know which published industry the
 * customers belong to. This mapping is an ASSUMPTION, stated with its
 * rationale and fit, and shown with every count it produces:
 *
 *   direct          the segment is what the code describes (law firms → 541110)
 *   partial         the code covers most of the segment, or more than it
 *   cross_industry  the segment spans every industry (small businesses): the
 *                   count is all employer establishments in a size range
 *
 * Segments that are not businesses (consumers, borrowers), are government
 * (municipalities), or are roles inside companies (developers, finance teams)
 * have no mapping: their customer count stays unknown rather than guessed.
 */
export type NaicsFit = "direct" | "partial" | "cross_industry";

export interface NaicsMapping {
  segment: string;
  /** NAICS 2017 codes as published by CBP ("total" = all sectors; "31" = 31–33, "44" = 44–45 as CBP publishes them). */
  codes: string[];
  fit: NaicsFit;
  rationale: string;
  /** Default size range of the serviceable market (employees per establishment); an assumption a person can change. */
  serviceableSize: { min: number; max: number | null; rationale: string };
}

const SMALL: NaicsMapping["serviceableSize"] = { min: 1, max: 99, rationale: "Assumption: establishments with 1–99 employees, where buyers are owners or office managers rather than procurement departments." };
const SMB_PRACTICE: NaicsMapping["serviceableSize"] = { min: 1, max: 49, rationale: "Assumption: practices with 1–49 employees, which rarely have in-house IT or operations staff." };
const MID: NaicsMapping["serviceableSize"] = { min: 5, max: 249, rationale: "Assumption: establishments with 5–249 employees, large enough to feel the workflow and small enough to lack custom systems." };

const M = (segment: string, codes: string[], fit: NaicsFit, rationale: string, serviceableSize = SMALL): NaicsMapping => ({ segment, codes, fit, rationale, serviceableSize });

const TABLE: NaicsMapping[] = [
  M("clinics", ["6211", "6212", "6213"], "partial", "Offices of physicians, dentists and other health practitioners (NAICS 6211–6213). Excludes hospital-owned outpatient sites.", SMB_PRACTICE),
  M("physicians", ["6211"], "direct", "Offices of physicians (NAICS 6211).", SMB_PRACTICE),
  M("medical practices", ["6211"], "direct", "Offices of physicians (NAICS 6211).", SMB_PRACTICE),
  M("hospitals", ["622"], "direct", "Hospitals (NAICS 622).", { min: 100, max: null, rationale: "Assumption: hospitals with 100+ employees; buyers are departments with procurement processes." }),
  M("accountants", ["541211"], "direct", "Offices of certified public accountants (NAICS 541211).", SMB_PRACTICE),
  M("cpas", ["541211"], "direct", "Offices of certified public accountants (NAICS 541211).", SMB_PRACTICE),
  M("bookkeepers", ["541219"], "partial", "Other accounting services, incl. bookkeeping and payroll services (NAICS 541219). Self-employed bookkeepers are not counted.", SMB_PRACTICE),
  M("contractors", ["238", "236"], "partial", "Specialty trade contractors and building construction (NAICS 238, 236). \"Contractor\" is also used for freelancers, who are not counted.", MID),
  M("subcontractors", ["238"], "partial", "Specialty trade contractors (NAICS 238).", MID),
  M("landlords", ["531110"], "partial", "Lessors of residential buildings (NAICS 531110). Individual landlords without employees are not counted.", SMALL),
  M("property managers", ["531311", "531312"], "direct", "Residential and nonresidential property managers (NAICS 531311, 531312).", SMALL),
  M("freight brokers", ["488510"], "direct", "Freight transportation arrangement (NAICS 488510).", SMALL),
  M("carriers", ["484"], "partial", "Truck transportation (NAICS 484). Owner-operators without employees are not counted.", SMALL),
  M("law firms", ["541110"], "direct", "Offices of lawyers (NAICS 541110).", SMB_PRACTICE),
  M("lawyers", ["541110"], "direct", "Offices of lawyers (NAICS 541110).", SMB_PRACTICE),
  M("attorneys", ["541110"], "direct", "Offices of lawyers (NAICS 541110).", SMB_PRACTICE),
  M("consultants", ["5416"], "partial", "Management, scientific and technical consulting services (NAICS 5416).", SMB_PRACTICE),
  M("manufacturers", ["31"], "direct", "Manufacturing (NAICS 31–33).", MID),
  M("warehouses", ["493"], "direct", "Warehousing and storage (NAICS 493).", MID),
  M("restaurants", ["7225"], "direct", "Restaurants and other eating places (NAICS 7225).", SMALL),
  M("retailers", ["44"], "direct", "Retail trade (NAICS 44–45).", SMALL),
  M("e-commerce sellers", ["454110"], "partial", "Electronic shopping and mail-order houses (NAICS 454110). Sellers on marketplaces classified elsewhere are not counted.", SMALL),
  M("e-commerce merchants", ["454110"], "partial", "Electronic shopping and mail-order houses (NAICS 454110).", SMALL),
  M("e-commerce stores", ["454110"], "partial", "Electronic shopping and mail-order houses (NAICS 454110).", SMALL),
  M("banks", ["5221"], "partial", "Depository credit intermediation (NAICS 5221), counted by branch establishment.", { min: 1, max: null, rationale: "Assumption: all depository establishments; branch counts overstate the number of buying institutions." }),
  M("credit unions", ["522130"], "direct", "Credit unions (NAICS 522130), counted by establishment.", { min: 1, max: null, rationale: "Assumption: all credit union establishments." }),
  M("insurers", ["5241"], "direct", "Insurance carriers (NAICS 5241).", { min: 10, max: null, rationale: "Assumption: carriers with 10+ employees." }),
  M("nonprofits", ["813"], "partial", "Religious, grantmaking, civic and professional organizations (NAICS 813). Nonprofit hospitals, schools and social services are classified elsewhere.", SMALL),
  M("small business", ["total"], "cross_industry", "All employer establishments in every sector. A small-business segment is not one industry.", { min: 1, max: 99, rationale: "Assumption: establishments with 1–99 employees (a common US small-business cut; the SBA uses industry-specific size standards)." }),
  M("small businesses", ["total"], "cross_industry", "All employer establishments in every sector.", { min: 1, max: 99, rationale: "Assumption: establishments with 1–99 employees." }),
  M("smbs", ["total"], "cross_industry", "All employer establishments in every sector.", { min: 1, max: 99, rationale: "Assumption: establishments with 1–99 employees." }),
  M("smb", ["total"], "cross_industry", "All employer establishments in every sector.", { min: 1, max: 99, rationale: "Assumption: establishments with 1–99 employees." }),
];

/** Industry fallback when the sources name no mappable segment. */
const INDUSTRY_TABLE: Record<string, NaicsMapping> = {
  healthcare_admin: M("healthcare providers", ["6211", "6212", "6213"], "partial", "Industry fallback: offices of physicians, dentists and other practitioners (NAICS 6211–6213); the sources named no specific segment.", SMB_PRACTICE),
  construction_real_estate: M("construction contractors", ["238", "236"], "partial", "Industry fallback: specialty trade and building contractors (NAICS 238, 236).", MID),
  logistics: M("trucking and freight", ["484", "488510"], "partial", "Industry fallback: truck transportation and freight arrangement (NAICS 484, 488510).", SMALL),
  professional_services: M("professional services firms", ["5411", "5416"], "partial", "Industry fallback: legal, accounting and consulting services (NAICS 5411, 5416).", SMB_PRACTICE),
  industrial_tech: M("manufacturers", ["31"], "partial", "Industry fallback: manufacturing (NAICS 31–33).", MID),
};

/** Segments that are deliberately unmapped, with the reason shown to people. */
export const UNMAPPED_REASON: Record<string, string> = {
  consumers: "Consumers are households, not businesses: Census business counts do not apply.",
  borrowers: "Borrowers are households: Census business counts do not apply.",
  homeowners: "Homeowners are households: Census business counts do not apply.",
  municipalities: "Local governments are counted by the Census of Governments, which is not connected yet.",
  agencies: "\"Agencies\" is ambiguous (government agencies or service agencies); no industry is assumed.",
  developers: "Developers are a role inside companies of every industry, not an industry.",
  "engineering teams": "Engineering teams are a role inside companies, not an industry.",
  "finance teams": "Finance teams are a role inside companies, not an industry.",
  startups: "Startups are not a published industry or size class.",
  enterprises: "Enterprises span every industry; firm-size data by industry is not connected yet.",
  shippers: "Shippers span every industry that ships goods; no single industry applies.",
  merchants: "\"Merchants\" spans retail and many service industries; no single industry is assumed.",
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function mapSegment(segment: string | null, industry: string | null): { mapping: NaicsMapping | null; reason: string } {
  const s = segment ? norm(segment) : null;
  if (s) {
    const hit = TABLE.find((m) => m.segment === s) ?? TABLE.find((m) => m.segment === s.replace(/s$/, "")) ?? TABLE.find((m) => `${m.segment}s` === s);
    if (hit) return { mapping: hit, reason: hit.rationale };
    if (UNMAPPED_REASON[s]) return { mapping: null, reason: UNMAPPED_REASON[s] };
  }
  const ind = industry ? INDUSTRY_TABLE[industry] : undefined;
  if (ind) return { mapping: ind, reason: ind.rationale };
  return { mapping: null, reason: s ? `No published industry is assumed for "${s}".` : "No customer segment or mappable industry is known." };
}

export const ALL_MAPPED_CODES = [...new Set([...TABLE, ...Object.values(INDUSTRY_TABLE)].flatMap((m) => m.codes))];
