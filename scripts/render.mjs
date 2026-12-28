import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { look, colors } from "../src/style.js";
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage();
page.on("pageerror", console.error);
page.on("console", (msg) => {
  if (msg.type() === "error") console.error(msg.text());
});
await page.goto("http://127.0.0.1:5173/");
const variants = process.argv.includes("--tea")
  ? []
  : await page.evaluate(async () => {
      const res = await fetch("/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "open" }),
      });
      return (await res.json()).recipes.map(({ name, cat, glass }) => ({
        name,
        cat,
        glass,
      }));
    });
mkdirSync("public/drinks", { recursive: true });
const unique = Array.from(
  new Set(
    variants
      .map(look)
      .filter((v) => !v.tea)
      .map((v) => JSON.stringify(v)),
  ),
).map((s) => JSON.parse(s));
for (const tone of Object.keys(colors))
  unique.push({ glass: "cup", tone, tea: true });
for (const mascot of [true, false])
  for (const v of unique) {
    const uri = await page.evaluate(
      async ({ v, mascot }) => {
        const { mount } = await import("/src/scene.js");
        const canvas = document.createElement("canvas");
        canvas.style.cssText =
          "position:fixed;top:0;left:0;width:" +
          (mascot ? 760 : 184) +
          "px;height:" +
          (mascot ? 680 : 200) +
          "px;background:#f8dee5";
        document.body.appendChild(canvas);
        const clean = mount(canvas, v, mascot && !v.tea);
        await new Promise((r) => setTimeout(r, 180));
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        canvas.dispatchEvent(
          new PointerEvent("pointermove", { clientX: canvas.offsetWidth / 2 }),
        );
        await new Promise((r) =>
          requestAnimationFrame(() => {
            copy.getContext("2d").drawImage(canvas, 0, 0);
            r();
          }),
        );
        const data = copy.toDataURL("image/webp", 0.91);
        clean();
        canvas.remove();
        return data;
      },
      { v, mascot },
    );
    const path =
      "public/drinks/" +
      (v.tea ? "tea" : v.glass) +
      "-" +
      v.tone +
      (mascot ? "-full" : "") +
      ".webp";
    writeFileSync(path, Buffer.from(uri.split(",")[1], "base64"));
    console.log(path, uri.length);
    if (process.argv.includes("--one")) break;
  }
await browser.close();
