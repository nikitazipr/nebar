import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync(".local", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(20000);
  await p.goto("http://127.0.0.1:5173/");
  const row = p.locator(".entry").first();
  const capture = async (name) =>
    p.screenshot({ path: ".local/" + name + ".png", animations: "disabled" });
  const background = (el) =>
    el.evaluate((node) => [
      getComputedStyle(node).backgroundColor,
      getComputedStyle(node).backgroundImage,
    ]);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await row.waitFor();
  for (const mode of ["dark", "light"]) {
    await p.emulateMedia({ colorScheme: mode });
    for (const width of [1280, 390]) {
      await p.setViewportSize({ width, height: 860 });
      await p.mouse.move(0, 0);
      const before = await background(row);
      await row.locator(".open").hover();
      const on = await background(row);
      assert.notDeepEqual(on, before);
      assert.deepEqual(await background(row.locator(".open")), [
        "rgba(0, 0, 0, 0)",
        "none",
      ]);
      await row.locator(".icon").hover();
      assert.deepEqual(await background(row), on);
      assert.deepEqual(await background(row.locator(".icon")), [
        "rgba(0, 0, 0, 0)",
        "none",
      ]);
      if (width === 1280) await capture("hover-" + mode);
    }
    await row.locator(".open").click();
    const modal = p.locator("dialog.recipe-dialog");
    await modal.waitFor();
    const bar = modal.locator(".ingredient-bar");
    const steps = bar.locator("button");
    const items = modal.locator(".items>div");
    assert.equal(await steps.count(), await items.count());
    for (const width of [320, 360, 390, 420, 768]) {
      await p.setViewportSize({ width, height: 860 });
      const cover = await modal.locator(".stage").boundingBox();
      const bounds = await modal.boundingBox();
      assert.equal(cover.width, bounds.width);
      assert.equal(cover.y, bounds.y);
      assert(await modal.evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
      const count = await steps.count();
      for (const i of width === 390
        ? Array.from({ length: count }, (_, i) => i)
        : [0, count - 1]) {
        const step = steps.nth(i);
        await step.click();
        const tip = bar.locator(".ingredient-tip");
        await tip.waitFor();
        const text = await items.nth(i).locator("dt,dd").allTextContents();
        assert.deepEqual(await tip.locator("span,b").allTextContents(), text);
        const [a, b] = await Promise.all([
          step.boundingBox(),
          tip.boundingBox(),
        ]);
        assert(
          a.width >= 24 &&
            b.x >= 0 &&
            b.x + b.width <= width &&
            b.y + b.height < a.y,
        );
        if (width === 390 && i === 0) await capture("step-" + mode);
        await p.keyboard.press("Escape");
        await tip.waitFor({ state: "hidden" });
      }
      if (width === 420) await capture("cover-" + mode);
    }
    await click("Закрыть");
    await modal.waitFor({ state: "hidden" });
  }
  assert.deepEqual(errors, []);
  console.log(
    "Whole-row hover, full-width cover and ingredient steps passed in both themes",
  );
} finally {
  await browser.close();
}
