import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = new URL("../site/", import.meta.url);
const output = new URL("../dist/", import.meta.url);
const names = (await readdir(source)).sort();
const hash = createHash("sha256");
for (const name of names) {
  hash.update(name).update(await readFile(new URL(name, source)));
}
hash.update(await readFile(new URL("../package-lock.json", import.meta.url)));
hash.update(await readFile(new URL(import.meta.url)));
const version = hash.digest("hex").slice(0, 16);
const worker = await readFile(new URL("sw.js", source), "utf8");
const assets = names.filter(name => name !== "sw.js" && !name.startsWith("_"));
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
const { metafile } = await build({
  entryPoints: [fileURLToPath(new URL("import.js", source))],
  outfile: fileURLToPath(new URL("import.js", output)),
  bundle: true,
  minify: true,
  platform: "browser",
  format: "esm",
  target: "safari16",
  metafile: true
});
const modules = new Set(Object.keys(metafile.inputs).flatMap(path => {
  const match = /^node_modules\/(@[^/]+\/[^/]+|[^/]+)\//.exec(path);
  return match ? [match[1]] : [];
}));
const notices = [];
for (const name of [...modules].sort()) {
  const folder = new URL("../node_modules/" + name + "/", import.meta.url);
  const files = await readdir(folder);
  const license = files.find(file => /^licen[cs]e(?:\.|$)/i.test(file));
  if (license) notices.push(name + "\n\n" + (await readFile(new URL(license, folder), "utf8")).trim());
}
await writeFile(new URL("third-party-notices.txt", output), notices.join("\n\n---\n\n") + "\n");
await writeFile(new URL("sw.js", output), worker
  .replace('"__BUILD_ID__"', JSON.stringify(version))
  .replace('["__ASSET_FILES__"]', JSON.stringify(["./", ...assets.map(name => "./" + name)])));
console.log("ntplayer: " + assets.length + " assets, " + version + " → " + fileURLToPath(output));
