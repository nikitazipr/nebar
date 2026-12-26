// Build the same React app against a captured local preview response for file:// checks.
// Nothing under .local is shipped to Vercel.
import { build } from "vite";
import { readFileSync, writeFileSync } from "node:fs";
const res = await fetch("http://127.0.0.1:5173/api", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    origin: "http://127.0.0.1:5173",
  },
  body: JSON.stringify({ action: "open", device: "f".repeat(32) }),
});
if (!res.ok) throw Error("Start local preview first");
const opening = await res.json();
if (!opening.recipes?.length) throw Error("No menu");
await build({
  base: "./",
  build: { outDir: ".local/audit", emptyOutDir: true },
});
const file = ".local/audit/index.html";
const mock = `<script>
location.hash='tgWebAppData=visual-fixture'
const request=window.fetch;
window.fetch=(url,options)=>url==='/api'&&JSON.parse(options.body).action==='open'?
 Promise.resolve(Response.json(${JSON.stringify(opening).replaceAll("<", "\\u003c")})):request(url,options)
</script>`;
writeFileSync(
  file,
  readFileSync(file, "utf8").replace("<head>", "<head>" + mock),
);
