/**
 * Dependency-graph helpers shared by MVP task plans and agent job pipelines.
 * Deterministic: ties are broken by input order.
 */
export interface GraphNode {
  key: string;
  dependsOn: readonly string[];
}

export interface GraphReport {
  /** Keys in a valid execution order (empty when there is a cycle). */
  order: string[];
  /** Execution levels: every node's dependencies are in earlier levels. */
  levels: string[][];
  missing: { key: string; dependsOn: string }[];
  duplicates: string[];
  /** Nodes on a cycle (empty when acyclic). */
  cycle: string[];
  selfDependencies: string[];
  ok: boolean;
}

export function analyzeGraph(nodes: readonly GraphNode[]): GraphReport {
  const keys = new Set<string>();
  const duplicates: string[] = [];
  for (const n of nodes) {
    if (keys.has(n.key)) duplicates.push(n.key);
    else keys.add(n.key);
  }
  const missing: GraphReport["missing"] = [];
  const selfDependencies: string[] = [];
  for (const n of nodes) for (const d of n.dependsOn) {
    if (d === n.key) selfDependencies.push(n.key);
    else if (!keys.has(d)) missing.push({ key: n.key, dependsOn: d });
  }

  // Kahn's algorithm over known edges.
  const indeg = new Map<string, number>();
  const out = new Map<string, string[]>();
  const uniq = nodes.filter((n, i) => nodes.findIndex((m) => m.key === n.key) === i);
  for (const n of uniq) { indeg.set(n.key, 0); out.set(n.key, []); }
  for (const n of uniq) for (const d of new Set(n.dependsOn)) {
    if (!keys.has(d) || d === n.key) continue;
    indeg.set(n.key, indeg.get(n.key)! + 1);
    out.get(d)!.push(n.key);
  }
  const levels: string[][] = [];
  let frontier = uniq.filter((n) => indeg.get(n.key) === 0).map((n) => n.key);
  const seen = new Set<string>();
  while (frontier.length) {
    levels.push(frontier);
    const next: string[] = [];
    for (const k of frontier) {
      seen.add(k);
      for (const m of out.get(k)!) {
        indeg.set(m, indeg.get(m)! - 1);
        if (indeg.get(m) === 0) next.push(m);
      }
    }
    frontier = uniq.map((n) => n.key).filter((k) => next.includes(k));
  }
  const cycle = uniq.map((n) => n.key).filter((k) => !seen.has(k));
  const ok = !duplicates.length && !missing.length && !cycle.length && !selfDependencies.length;
  return { order: cycle.length ? [] : levels.flat(), levels: cycle.length ? [] : levels, missing, duplicates, cycle, selfDependencies, ok };
}

/** All transitive dependents of `key`. */
export function dependentsOf(nodes: readonly GraphNode[], key: string): string[] {
  const result = new Set<string>();
  const stack = [key];
  while (stack.length) {
    const k = stack.pop()!;
    for (const n of nodes) if (n.dependsOn.includes(k) && !result.has(n.key)) { result.add(n.key); stack.push(n.key); }
  }
  return nodes.map((n) => n.key).filter((k) => result.has(k));
}
