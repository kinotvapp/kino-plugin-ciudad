// tools/build-kino.mjs: what Kino installs, what goes in the packs, and that the same source always gives the same bytes.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { esbuild } from "../tools/build-kino.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const skip = esbuild(["--version"], "ignore").status !== 0 && "esbuild cannot be run through npx (no network and not cached)";
const list = (dir) => readdirSync(dir, { recursive: true }).filter((p) => statSync(join(dir, p)).isFile() && !p.endsWith(".md")).map((p) => p.replaceAll("\\", "/")).sort();
const own = () => ["kino-plugin.json", "kino-files.json"].map((f) => readFileSync(join(root, f), "utf8"));

test("the installed part is the page and the intro, the rest is in two packs", { skip }, (t) => {
  const temp = mkdtempSync(join(tmpdir(), "kino-build-test-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const before = own(), [a, b] = ["a", "b"].map((n) => join(temp, n));
  for (const [out, cwd] of [[a, root], [b, temp]]) {
    const r = spawnSync(process.execPath, [join(root, "tools", "build-kino.mjs"), "--out", out], { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  }
  assert.deepEqual(own(), before, "the repository's own files");
  for (const f of ["kino-files.json", "kino-plugin.json", "packs/juego/main.js"]) assert.ok(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), `${f} differs between builds`);

  const index = JSON.parse(readFileSync(join(a, "kino-files.json"), "utf8")), game = list(join(root, "game"));
  const paths = (files) => files.map((f) => f.path).sort();
  assert.deepEqual(paths(index.files), game.filter((p) => p === "index.html" || p.startsWith("intro/")).map((p) => `game/${p}`));
  assert.deepEqual(paths(index.packs.arte), game.filter((p) => /^(sprites|assets|sounds)\//.test(p)));
  assert.deepEqual(paths(index.packs.juego), ["main.js"]);
  assert.doesNotMatch(readFileSync(join(a, "packs/juego/main.js"), "utf8"), /(\bfrom|\bimport)\s*\(?\s*["']\.{1,2}\//);

  const hashed = (f, path) => assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"), f.sha256, f.path);
  for (const f of index.files) hashed(f, join(root, f.path));
  for (const [id, files] of Object.entries(index.packs)) for (const f of files) hashed(f, join(a, "packs", id, f.path));
  for (const f of index.packs.arte) hashed(f, join(root, "game", f.path));
  assert.ok(Object.values(index.packs).flat().reduce((n, f) => n + f.bytes, 0) < 32_000_000);
  assert.deepEqual(JSON.parse(readFileSync(join(a, "kino-plugin.json"), "utf8")).screen.web.packs.map((p) => [p.id, p.prefetch]), [["arte", "always"], ["juego", "always"]]);
});
