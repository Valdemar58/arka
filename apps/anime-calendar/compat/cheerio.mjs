// Remove once Cheerio supports domutils 4. Both cheerio-select 2 and
// css-select 5 expect the node guards domutils 3 re-exported from domhandler.
// Keep traversal and parsing in the patched upstream packages.
import { createRequire } from "node:module";
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const entry = createRequire(import.meta.url).resolve("domutils");
const pkg = JSON.parse(readFileSync(resolve(dirname(entry), "../package.json"), "utf8"));
if (pkg.name !== "domutils" || pkg.version !== "4.1.2") {
  throw new Error("Review the Cheerio adapter before changing domutils");
}
const guards = 'export { isTag, isText, isComment, isCDATA, isDocument, hasChildren } from "domhandler";';
if (!readFileSync(entry, "utf8").includes(guards)) {
  appendFileSync(entry, "\n" + guards + "\n");
}
