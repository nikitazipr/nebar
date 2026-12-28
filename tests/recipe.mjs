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
    const steps = bar.locator(".ingredient-step");
    const items = modal.locator(".items>div");
    assert.equal(await steps.count(), await items.count());
    for (const width of [320, 360, 390, 420, 768]) {
      await p.setViewportSize({ width, height: 860 });
      const cover = await modal.locator(".stage").boundingBox();
      const bounds = await modal.boundingBox();
      assert.equal(cover.width, bounds.width);
      assert.equal(cover.y, bounds.y);
      assert(await modal.evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
      const heart = await modal.locator(".recipe-name .icon").boundingBox();
      const close = await modal.locator(".dialog-head .icon").boundingBox();
      const art = await modal
        .locator(".stage .model, .stage > .photo")
        .first()
        .boundingBox();
      assert(
        heart.x + heart.width <= close.x && Math.abs(heart.y - close.y) < 1,
      );
      assert(Math.abs(art.x + art.width / 2 - bounds.x - bounds.width / 2) < 1);
      assert.equal(
        await modal.getByRole("button", { name: "Рассмотреть в 3D" }).count(),
        0,
      );
      const title = bar.locator(".line");
      const track = bar.locator(".ingredient-track");
      const {
        y: initialY,
        height,
        x: start,
        width: length,
      } = await track.boundingBox();
      const header = await title.boundingBox();
      assert(Math.abs(start + length / 2 - header.x - header.width / 2) < 1);
      assert(
        Math.abs(
          length - Math.max(header.width * 0.8, 24 * (await steps.count())),
        ) < 1,
      );
      assert.equal(height, 24);
      assert(
        await steps.evaluateAll((nodes) =>
          nodes.every(
            (n) =>
              !n.textContent.trim() && n.getAttribute("aria-label")?.length > 0,
          ),
        ),
      );
      assert(
        await steps.evaluateAll((nodes) =>
          nodes.every(
            (node, i) =>
              !i ||
              Math.abs(
                nodes[i - 1].getBoundingClientRect().right -
                  node.getBoundingClientRect().left,
              ) < 1,
          ),
        ),
      );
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
        const arrow = await tip.evaluate((el) =>
          parseFloat(getComputedStyle(el).getPropertyValue("--arrow")),
        );
        assert(Math.abs(b.x + arrow - a.x - a.width / 2) < 1);
        const head = await title.boundingBox();
        assert(
          (await title.locator("h3").isVisible()) &&
            (await title.locator("span").isVisible()),
        );
        assert(b.y + b.height <= head.y && head.y + head.height <= a.y);
        assert(Math.abs((await track.boundingBox()).y - initialY) < 1);
        const marker = await bar.locator(".step-indicator").boundingBox();
        assert(
          marker.width < a.width &&
            marker.height < a.height &&
            Math.abs(marker.x + marker.width / 2 - a.x - a.width / 2) < 1 &&
            Math.abs(marker.y + marker.height / 2 - a.y - a.height / 2) < 1,
        );
        if (width === 390 && [0, 2, count - 1].includes(i))
          await capture("step-" + i + "-" + mode);
        await p.keyboard.press("Escape");
        await tip.waitFor({ state: "hidden" });
      }
      if (width === 420) await capture("cover-" + mode);
    }
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await steps.first().click();
    await steps.last().click();
    const moving = bar.locator(".step-indicator");
    assert(
      await moving.evaluate((el) =>
        el.getAnimations().some((a) => a.transitionProperty === "transform"),
      ),
    );
    await moving.evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished)),
    );
    const dot = await moving.boundingBox();
    const chosen = await steps.last().boundingBox();
    assert(Math.abs(dot.x + dot.width / 2 - chosen.x - chosen.width / 2) < 1);
    assert.equal(await bar.locator('[aria-pressed="true"]').count(), 1);
    await steps.last().click();
    await bar.locator(".ingredient-tip").waitFor({ state: "hidden" });
    await p.emulateMedia({ reducedMotion: "reduce" });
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
