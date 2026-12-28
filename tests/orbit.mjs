import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const fallback of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (fallback)
      await page.addInitScript(() =>
        Object.defineProperty(window, "WebGL2RenderingContext", {
          value: undefined,
        }),
      );
    await page.goto("http://127.0.0.1:5173/");
    await page.locator(".entry .open").first().click();
    const panel = page.locator("dialog");
    const button = (name) => panel.getByRole("button", { name, exact: true });
    await button("360°").click();
    const target = panel.locator('.orbit .model[aria-busy="false"]');
    await target.waitFor();
    assert.equal(await target.locator("video").count(), fallback ? 1 : 0);
    if (fallback)
      assert.equal(
        await target.locator("video").evaluate((v) => v.duration),
        12,
      );
    // Compare just the glass. Keyboard focus and hovered controls differ after Home.
    const { x, y, width, height } = await target.boundingBox();
    const capture = () =>
      page.screenshot({
        clip: {
          x: x + width * 0.22,
          y: y + 6,
          width: width * 0.56,
          height: height - 12,
        },
      });
    const start = await capture();
    await target.press("Shift+ArrowRight");
    await page.waitForTimeout(300);
    const moved = await capture();
    assert(!moved.equals(start));
    await page.mouse.move(x + width * 0.25, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.75, y + height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(350);
    const drags = await capture();
    assert(!moved.equals(drags));
    assert(drags.equals(await capture()), "angle changed after release");
    await button("Вращать").click();
    await page.waitForTimeout(500);
    await button("Пауза").click();
    await page.waitForTimeout(250);
    assert(!drags.equals(await capture()));
    await target.press("Home");
    await page.waitForTimeout(500);
    assert(
      start.equals(await capture()),
      "Home did not restore the exact front view",
    );
    await page.screenshot({
      path: ".local/orbit-" + (fallback ? "fallback" : "gl") + ".png",
    });
    assert.deepEqual(errors, []);
    console.log(
      fallback ? "Video" : "WebGL",
      "rotation, drag, pause and front view passed",
    );
    if (!fallback) {
      const stats = await page.evaluate(async () => {
        const { createHighball } = await import("/src/highball.js");
        const canvas = document.createElement("canvas");
        canvas.style.cssText =
          "width:128px;height:192px;position:fixed;inset:0;";
        document.body.append(canvas);
        const obj = createHighball(canvas, "cola");
        const c = document.createElement("canvas");
        c.width = 128;
        c.height = 192;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        const frame = (t) => {
          obj.draw(t);
          ctx.clearRect(0, 0, 128, 192);
          ctx.drawImage(canvas, 0, 0);
          return ctx.getImageData(0, 0, 128, 192).data;
        };
        let start = frame(0),
          last = start;
        const deltas = [];
        for (let i = 1; i <= 720; i++) {
          const now = frame(i / 720);
          let delta = 0;
          for (let j = 0; j < last.length; j++)
            delta += Math.abs(now[j] - last[j]);
          deltas.push(delta / last.length);
          last = now;
        }
        obj.dispose();
        const seam = deltas.at(-1);
        deltas.sort((a, b) => a - b);
        return {
          same: start.every((n, i) => n === last[i]),
          seam,
          median: deltas[360],
          min: deltas[0],
          max: deltas.at(-1),
        };
      });
      console.log(stats);
      assert(stats.same && stats.min > 0 && stats.max < 3 * stats.median);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
