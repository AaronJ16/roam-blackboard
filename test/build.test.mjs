// The roam/js copy that build-roamjs.sh makes. It is built in a temp folder, so
// a test run never replaces the roam-js.js someone built on purpose.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";

const root = new URL("../", import.meta.url);

test("build-roamjs.sh makes a script that Roam can run from a code block", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "workbench-build-"));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const f of ["build-roamjs.sh", "extension.js"]) copyFileSync(new URL(f, root), join(dir, f));
  execFileSync(join(dir, "build-roamjs.sh"));

  const src = readFileSync(join(dir, "extension.js"), "utf8"), out = readFileSync(join(dir, "roam-js.js"), "utf8");
  assert.doesNotMatch(out, /^\s*export\b/m);
  assert.ok(out.endsWith("\nwindow.__workbenchExt = { onload, onunload };\nonload();\n})();\n"));
  assert.doesNotThrow(() => new vm.Script(out)); // parses; nothing is run
  // Three backticks would end the roam/js code block early.
  for (const text of [src, out]) assert.ok(!text.includes("`".repeat(3)));
});
