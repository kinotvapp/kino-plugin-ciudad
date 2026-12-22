// A CRLF save changes the bytes the build hashes but not the bytes git stores (* text=auto eol=lf): kino-files.json would lie.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("no file listed in kino-files.json has a CR byte in the working tree", () => {
  const files = JSON.parse(readFileSync(new URL("../kino-files.json", import.meta.url), "utf8"));
  const paths = files.files.map((f) => f.path).filter((p) => /\.(mjs|js|json|tmj|tsj|md|html)$/.test(p));
  assert.ok(paths.length > 0);
  const bad = paths.filter((p) => readFileSync(new URL("../" + p, import.meta.url)).includes(13));
  assert.deepEqual(bad, [], "files saved with CRLF");
});
