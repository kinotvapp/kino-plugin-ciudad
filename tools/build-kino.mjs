// What Kino installs is game/index.html and the intro pictures; the city goes in two packs it downloads once the game is open.
//   node tools/build-kino.mjs [--sign <author-key.pem> --repo owner/repo] [--out <dir>]
// game/ stays the source (and what the web serves): packs/, kino-files.json and kino-plugin.json are what this writes.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ESBUILD = "esbuild@0.21.5"; // exact: another version may write other bytes, and the hashes are signed
const WIFI_BYTES = 32_000_000; // from this size on Kino waits for Wi-Fi to prefetch
const PACKS = { juego: { es: "El juego", en: "The game" }, arte: { es: "La ciudad", en: "The city" } };

/** Runs the pinned esbuild from the repository's root, so no path in the bundle depends on where the build was called from. */
export function esbuild(args, stdio = "inherit") {
  const all = ["--yes", ESBUILD, ...args], o = { cwd: ROOT, stdio };
  // npx is npx.cmd on Windows, which only a shell runs; no Windows path holds a quote
  return process.platform === "win32" ? spawnSync(`npx ${all.map((a) => `"${a}"`).join(" ")}`, { ...o, shell: true }) : spawnSync("npx", all, o);
}

const listed = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !f.name.toLowerCase().endsWith(".md"))
  .map((f) => relative(dir, join(f.parentPath ?? f.path, f.name)).replaceAll("\\", "/"));

function build(temp, out, sign) {
  const stage = join(temp, "stage"), meta = join(temp, "meta.json");
  const manifest = JSON.parse(readFileSync(join(ROOT, "kino-plugin.json"), "utf8"));
  const copy = (from, to = from) => cpSync(join(ROOT, from), join(stage, to));
  mkdirSync(join(stage, "game", "intro"), { recursive: true });
  copy(manifest.entry);

  // identifiers are kept so error reports stay readable
  const r = esbuild(["game/main.js", "--bundle", "--format=esm", "--target=es2022", "--platform=browser", "--charset=utf8",
    "--minify-whitespace", "--minify-syntax", "--legal-comments=inline", "--log-level=warning",
    `--outfile=${join(stage, "packs", "juego", "main.js")}`, `--metafile=${meta}`]);
  if (r.status !== 0) throw new Error(`esbuild failed${r.error ? `: ${r.error.message}` : ""}`);

  // every file of game/ is bundled or copied: a new kind of file is not silently left out
  const bundled = new Set(Object.keys(JSON.parse(readFileSync(meta, "utf8")).inputs)), lost = [];
  for (const file of listed(join(ROOT, "game"))) {
    const top = file.split("/")[0];
    if (file === "index.html" || top === "intro") copy(`game/${file}`);
    else if (["sprites", "assets", "sounds"].includes(top)) copy(`game/${file}`, `packs/arte/${file}`);
    else if (!bundled.has(`game/${file}`)) lost.push(`game/${file}`);
  }
  if (lost.length) throw new Error(`neither bundled from game/main.js nor copied (teach tools/build-kino.mjs where they go, or remove them): ${lost.join(", ")}`);

  manifest.screen.web.packs = Object.entries(PACKS).map(([id, title]) => ({ id, title, prefetch: "always" }));
  writeFileSync(join(stage, "kino-plugin.json"), JSON.stringify(manifest, null, 2) + "\n");
  // the key is never read here: its path is only passed on; stderr is inherited for the fingerprint line
  const lister = spawnSync(process.execPath, [join(ROOT, "sdk", "game", "build-files.mjs"), stage, ...sign], { stdio: "inherit" });
  if (lister.status !== 0) throw new Error("sdk/game/build-files.mjs failed");

  const index = JSON.parse(readFileSync(join(stage, "kino-files.json"), "utf8"));
  const size = (files) => files.reduce((n, f) => n + f.bytes, 0), shown = (files) => `${files.length} files, ${Math.round(size(files) / 1000)} KB`;
  const packed = size(Object.values(index.packs).flat());
  if (packed >= WIFI_BYTES) throw new Error(`the packs are ${packed} bytes: from ${WIFI_BYTES} on Kino waits for Wi-Fi to download them`);

  mkdirSync(out, { recursive: true });
  rmSync(join(out, "packs"), { recursive: true, force: true });
  for (const name of ["packs", "kino-files.json", "kino-plugin.json"]) cpSync(join(stage, name), join(out, name), { recursive: true });
  console.error(`installed: ${shown(index.files)}; ${Object.entries(index.packs).map(([id, files]) => `pack ${id}: ${shown(files)}`).join("; ")}`);
}

function main() {
  let temp;
  try {
    const { values: v } = parseArgs({ options: { sign: { type: "string" }, repo: { type: "string" }, out: { type: "string" } } });
    if ((v.sign === undefined) !== (v.repo === undefined)) throw new Error("--sign and --repo go together");
    temp = mkdtempSync(join(tmpdir(), "kino-build-"));
    build(temp, resolve(v.out ?? ROOT), v.sign === undefined ? [] : ["--sign", resolve(v.sign), "--repo", v.repo]);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    if (temp && existsSync(temp)) rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
