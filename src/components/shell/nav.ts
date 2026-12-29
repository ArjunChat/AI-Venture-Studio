export type NavIcon =
  | "overview" | "pipeline" | "research" | "evidence" | "scoring" | "portfolio" | "agents" | "runs" | "operations"
  | "approvals" | "finance" | "funding" | "audit" | "settings" | "intelligence" | "ai" | "discovery" | "validation";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  match?: string[];
  badgeKey?: "pendingApprovals";
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Command", items: [{ href: "/", label: "Overview", icon: "overview" }] },
  {
    label: "Opportunity Intelligence",
    items: [
      { href: "/discovery", label: "Discovery Command Center", icon: "discovery", match: ["/discovery"] },
      { href: "/validation", label: "Validation Workspace", icon: "validation", match: ["/validation"] },
      { href: "/intelligence", label: "Intelligence Engine", icon: "intelligence", match: ["/intelligence"] },
      { href: "/opportunities", label: "Opportunity Pipeline", icon: "pipeline" },
      { href: "/research", label: "Research Workspace", icon: "research" },
      { href: "/evidence", label: "Evidence Library", icon: "evidence" },
      { href: "/scoring", label: "Opportunity Scoring", icon: "scoring" },
    ],
  },
  {
    label: "Portfolio",
    items: [
      { href: "/ventures", label: "Venture Portfolio", icon: "portfolio" },
      { href: "/funding", label: "Funding Intelligence", icon: "funding" },
    ],
  },
  {
    label: "Agent Operations",
    items: [
      { href: "/agents", label: "Agent Command Center", icon: "agents", match: ["/agents"] },
      { href: "/ai", label: "AI Intelligence", icon: "ai", match: ["/ai"] },
      { href: "/runs", label: "Execution History", icon: "runs" },
      { href: "/operations", label: "Execution Operations", icon: "operations", match: ["/operations"] },
    ],
  },
  {
    label: "Governance",
    items: [
      { href: "/approvals", label: "Human Approvals", icon: "approvals", badgeKey: "pendingApprovals" },
      { href: "/finance", label: "Finance & Costs", icon: "finance" },
      { href: "/audit", label: "Activity & Audit", icon: "audit" },
      { href: "/settings", label: "Settings", icon: "settings" },
    ],
  },
];
