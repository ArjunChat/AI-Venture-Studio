/**
 * Runnable MVP scaffold (Phase 3.5).
 *
 * Generates a small, zero-dependency Node package whose tests can actually be
 * run inside the build sandbox: input validation that mirrors the OpenAPI
 * contract, an in-memory repository with account isolation, and tests that
 * check both against the generated contract and feature files. It is a
 * starting point a developer replaces, not a working product.
 *
 * Every string interpolated into code is passed through JSON.stringify so that
 * venture-supplied names cannot break out of a string literal.
 */
import type { ArtifactInput } from "./artifacts";
import type { EntitySpec, Requirement, Story } from "./product";

const j = (v: unknown) => JSON.stringify(v);

export const RUNNABLE_PATHS = ["package.json", "src/validation.js", "src/store.js", "test/validation.test.js", "test/store.test.js", "test/contract.test.js", "test/features.test.js"] as const;

export function runnableScaffold(ventureName: string, entities: EntitySpec[], requirements: Requirement[], stories: Story[]): ArtifactInput[] {
  const entityReqs = requirements.filter((r) => r.source === "blueprint.entity").map((r) => r.id);
  const pkgName = ventureName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "venture-mvp";
  const tables = entities.map((e) => e.table);
  const files: ArtifactInput[] = [];

  files.push({
    path: "package.json", kind: "config_template", traces: [],
    content: JSON.stringify({ name: pkgName, version: "0.0.0", private: true, type: "module", description: "Generated MVP scaffold. Zero dependencies.", scripts: { test: "node --test" }, engines: { node: ">=20" } }, null, 2) + "\n",
  });

  files.push({
    path: "src/validation.js", kind: "code", traces: entityReqs,
    content: `// Input validation that mirrors components.schemas.*Input in api/openapi.json.
export const NAME_MAX = 200;

/** Returns a list of problems; an empty list means the input is valid. */
export function validateInput(input) {
  const errors = [];
  if (input === null || typeof input !== "object" || Array.isArray(input)) return ["body must be an object"];
  if (typeof input.name !== "string") errors.push("name is required");
  else if (input.name.trim().length < 1) errors.push("name must not be empty");
  else if (input.name.length > NAME_MAX) errors.push(\`name must be at most \${NAME_MAX} characters\`);
  if ("data" in input && (input.data === null || typeof input.data !== "object" || Array.isArray(input.data))) errors.push("data must be an object");
  for (const key of Object.keys(input)) if (key !== "name" && key !== "data") errors.push(\`unknown field \${key}\`);
  return errors;
}
`,
  });

  files.push({
    path: "src/store.js", kind: "code", traces: entityReqs,
    content: `// In-memory repository. Every record belongs to one account; reads and writes
// from another account behave as if the record does not exist.
import { randomUUID } from "node:crypto";
import { validateInput } from "./validation.js";

export const TABLES = ${j(tables)};

export function createStore() {
  const rows = new Map(TABLES.map((t) => [t, new Map()]));
  const table = (t) => {
    const m = rows.get(t);
    if (!m) throw new Error(\`unknown table \${t}\`);
    return m;
  };
  const needAccount = (accountId) => {
    if (typeof accountId !== "string" || !accountId) throw new Error("accountId is required");
  };
  return {
    create(t, accountId, input) {
      needAccount(accountId);
      const errors = validateInput(input);
      if (errors.length) { const e = new Error(errors.join("; ")); e.status = 422; throw e; }
      const row = { id: randomUUID(), account_id: accountId, name: input.name.trim(), data: input.data ?? {}, created_at: new Date().toISOString() };
      table(t).set(row.id, row);
      return { ...row };
    },
    get(t, accountId, id) {
      needAccount(accountId);
      const row = table(t).get(id);
      return row && row.account_id === accountId ? { ...row } : null;
    },
    list(t, accountId) {
      needAccount(accountId);
      return [...table(t).values()].filter((r) => r.account_id === accountId).map((r) => ({ ...r }));
    },
    remove(t, accountId, id) {
      needAccount(accountId);
      const row = table(t).get(id);
      if (!row || row.account_id !== accountId) return false;
      return table(t).delete(id);
    },
  };
}
`,
  });

  files.push({
    path: "test/validation.test.js", kind: "test_spec", traces: entityReqs,
    content: `import { test } from "node:test";
import assert from "node:assert/strict";
import { validateInput, NAME_MAX } from "../src/validation.js";

test("accepts a minimal valid input", () => {
  assert.deepEqual(validateInput({ name: "First" }), []);
  assert.deepEqual(validateInput({ name: "With data", data: { a: 1 } }), []);
});

test("rejects missing, empty and over-long names", () => {
  assert.ok(validateInput({}).length > 0);
  assert.ok(validateInput({ name: "   " }).length > 0);
  assert.ok(validateInput({ name: "x".repeat(NAME_MAX + 1) }).length > 0);
});

test("rejects non-object bodies, non-object data and unknown fields", () => {
  for (const bad of [null, "text", 3, []]) assert.ok(validateInput(bad).length > 0);
  assert.ok(validateInput({ name: "a", data: [] }).length > 0);
  assert.ok(validateInput({ name: "a", extra: true }).length > 0);
});
`,
  });

  files.push({
    path: "test/store.test.js", kind: "test_spec", traces: entityReqs,
    content: `import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, TABLES } from "../src/store.js";

test("declares one table per entity", () => {
  assert.deepEqual(TABLES, ${j(tables)});
});

for (const t of TABLES) {
  test(\`\${t}: create, read, list and remove within one account\`, () => {
    const s = createStore();
    const row = s.create(t, "acct-a", { name: "Example" });
    assert.equal(s.get(t, "acct-a", row.id).name, "Example");
    assert.equal(s.list(t, "acct-a").length, 1);
    assert.equal(s.remove(t, "acct-a", row.id), true);
    assert.equal(s.get(t, "acct-a", row.id), null);
  });

  test(\`\${t}: another account cannot read, list or delete the record\`, () => {
    const s = createStore();
    const row = s.create(t, "acct-a", { name: "Private" });
    assert.equal(s.get(t, "acct-b", row.id), null);
    assert.equal(s.list(t, "acct-b").length, 0);
    assert.equal(s.remove(t, "acct-b", row.id), false);
    assert.ok(s.get(t, "acct-a", row.id));
  });

  test(\`\${t}: invalid input is refused with status 422\`, () => {
    const s = createStore();
    assert.throws(() => s.create(t, "acct-a", { name: "" }), (e) => e.status === 422);
    assert.throws(() => s.create(t, "", { name: "ok" }), /accountId/);
  });
}
`,
  });

  files.push({
    path: "test/contract.test.js", kind: "test_spec", traces: entityReqs,
    content: `import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TABLES } from "../src/store.js";
import { NAME_MAX } from "../src/validation.js";

const spec = JSON.parse(readFileSync(new URL("../api/openapi.json", import.meta.url), "utf8"));
const ENTITIES = ${j(entities.map((e) => ({ table: e.table, path: e.path, schema: e.schema })))};

test("the contract is OpenAPI 3", () => {
  assert.match(spec.openapi, /^3\\./);
  assert.ok(spec.paths && Object.keys(spec.paths).length > 0);
});

test("every entity has a collection path and an input schema matching validation", () => {
  assert.equal(ENTITIES.length, TABLES.length);
  for (const e of ENTITIES) {
    assert.ok(spec.paths[e.path], \`missing path \${e.path}\`);
    const input = spec.components.schemas[\`\${e.schema}Input\`];
    assert.ok(input, \`missing schema \${e.schema}Input\`);
    assert.ok((input.required ?? []).includes("name"));
    assert.equal(input.properties.name.maxLength, NAME_MAX);
  }
});
`,
  });

  files.push({
    path: "test/features.test.js", kind: "test_spec", traces: stories.map((s) => s.id),
    content: `import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FEATURES = ${j(stories.map((s) => `${s.id.toLowerCase()}.feature`))};

for (const file of FEATURES) {
  test(\`\${file} is well-formed Gherkin\`, () => {
    const text = readFileSync(new URL(\`../tests/features/\${file}\`, import.meta.url), "utf8");
    assert.match(text, /^Feature: /m);
    const scenarios = text.split(/^\\s*Scenario: /m).slice(1);
    assert.ok(scenarios.length > 0, "no scenarios");
    for (const s of scenarios) for (const kw of ["Given ", "When ", "Then "]) assert.ok(s.includes(kw), \`scenario missing \${kw.trim()}\`);
  });
}
`,
  });

  return files;
}
