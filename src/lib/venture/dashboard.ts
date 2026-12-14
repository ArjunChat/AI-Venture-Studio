/**
 * Portfolio execution view (pure). Summarises where each venture stands in
 * execution. It reports budget REQUIREMENTS from the venture's own records;
 * it never allocates capital or ranks ventures for funding.
 */
export const EXECUTION_STAGES = [
  { key: "no_blueprint", label: "Needs blueprint" },
  { key: "blueprint", label: "Blueprint" },
  { key: "product_development", label: "Product development" },
  { key: "mvp_build", label: "MVP build" },
  { key: "launch_preparation", label: "Launch preparation" },
  { key: "launch_ready", label: "Launch-ready" },
  { key: "launched", label: "Launched" },
] as const;
export type ExecutionStage = (typeof EXECUTION_STAGES)[number]["key"];
export function executionStageLabel(k: string) {
  return EXECUTION_STAGES.find((s) => s.key === k)?.label ?? k;
}

export interface ExecutionInput {
  ventureId: string;
  ventureName: string;
  ventureStatus: string;
  blueprint: { version: number; completeness: number } | null;
  deliverables: { total: number; accepted: number };
  tasks: { total: number; done: number; blocked: number };
  lastCheck: { status: string; failed: number } | null;
  opsDocs: number;
  launch: { score: number; launchReady: boolean; blockers: number } | null;
  gtmReadiness: number | null;
  jobs: { failed: number; blocked: number; awaitingApproval: number };
  pendingApprovals: number;
  budget: { buildUsdMin: number | null; buildUsdMax: number | null; peakCashNeedUsd: number | null };
}

export interface ExecutionRow extends ExecutionInput {
  stage: ExecutionStage;
  blockers: string[];
  approvalsRequired: number;
  nextStep: string;
}

export const EXECUTION_CAVEAT = "Budget figures are requirements and estimates from each venture's own records. VentureOS does not allocate capital; funding decisions need a budget_allocation approval.";

export function executionStage(v: ExecutionInput): ExecutionStage {
  if (["launched", "growing", "profitable"].includes(v.ventureStatus)) return "launched";
  if (!v.blueprint) return "no_blueprint";
  if (v.launch?.launchReady) return "launch_ready";
  if (v.tasks.total && v.tasks.done === v.tasks.total) return "launch_preparation";
  if (v.tasks.total || v.lastCheck) return "mvp_build";
  if (v.deliverables.total) return "product_development";
  return "blueprint";
}

const NEXT: Record<ExecutionStage, string> = {
  no_blueprint: "Generate the venture blueprint",
  blueprint: "Fill the blueprint's missing sections, then generate product deliverables",
  product_development: "Review deliverables and generate the implementation package",
  mvp_build: "Complete implementation tasks and record external test results",
  launch_preparation: "Work through the launch readiness checklist",
  launch_ready: "Launch is a human decision outside VentureOS",
  launched: "Track KPIs and growth experiments",
};

export function executionRow(v: ExecutionInput): ExecutionRow {
  const stage = executionStage(v);
  const blockers: string[] = [];
  if (v.tasks.blocked) blockers.push(`${v.tasks.blocked} task(s) blocked`);
  if (v.lastCheck?.failed) blockers.push(`${v.lastCheck.failed} static check(s) failed`);
  if (v.jobs.failed) blockers.push(`${v.jobs.failed} agent job(s) failed`);
  if (v.jobs.blocked) blockers.push(`${v.jobs.blocked} agent job(s) blocked`);
  if (v.launch?.blockers) blockers.push(`${v.launch.blockers} launch item(s) blocked`);
  return { ...v, stage, blockers, approvalsRequired: v.pendingApprovals + v.jobs.awaitingApproval, nextStep: NEXT[stage] };
}

export function executionPortfolio(items: readonly ExecutionInput[]) {
  const rows = items.map(executionRow);
  const byStage = EXECUTION_STAGES.map((s) => ({ ...s, count: rows.filter((r) => r.stage === s.key).length }));
  return {
    rows,
    byStage,
    totals: {
      ventures: rows.length,
      blocked: rows.filter((r) => r.blockers.length).length,
      approvalsRequired: rows.reduce((n, r) => n + r.approvalsRequired, 0),
      openTasks: rows.reduce((n, r) => n + (r.tasks.total - r.tasks.done), 0),
    },
    caveat: EXECUTION_CAVEAT,
  };
}
