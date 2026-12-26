import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await b.newPage({
    viewport: { width: 393, height: 852 },
    colorScheme: "dark",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5173/");
  const click = async (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const shot = async (name) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: ".local/" + name + ".png" });
  };
  await page.locator(".entry").first().waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await shot("dark");
  await page.locator(".open").nth(1).click();
  await page.locator("dialog").waitFor();
  await shot("mulled");
  for (const width of [320, 360, 393, 768]) {
    await page.setViewportSize({ width, height: 840 });
    const m = await page.evaluate(() => {
      const edges = [...document.querySelectorAll("dialog .items>div")].map(
        (row) => [
          row.firstElementChild.getBoundingClientRect().left,
          innerWidth - row.lastElementChild.getBoundingClientRect().right,
        ],
      );
      return {
        edges,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert(!m.overflow);
    assert(
      m.edges.every(
        ([left, right]) =>
          left >= 24 && right >= 24 && Math.abs(left - right) < 1,
      ),
    );
  }
  await click("Закрыть");
  await click("Светлая тема");
  await page.reload();
  await page.locator(".entry").first().waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.setViewportSize({ width: 393, height: 852 });
  await page.locator(".open").nth(1).click();
  await shot("mulled-light");
  await click("Закрыть");
  await click("Тёмная тема");
  for (const width of [320, 360, 393, 768, 801, 900, 1280, 1440]) {
    await page.setViewportSize({ width, height: 880 });
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector(".bar").scrollWidth <= innerWidth,
      ),
      "overflow " + width,
    );
  }
  await shot("wide-dark");
  const data =
    "data:image/webp;base64," +
    readFileSync("public/drinks/cup-red.webp").toString("base64");
  let syncCount = 0;
  await page.route("**/api", async (route) => {
    const payload = route.request().postDataJSON();
    if (payload.action === "sync") {
      const res = await route.fetch({
        postData: { ...payload, version: "test" },
      });
      const d = await res.json();
      syncCount++;
      d.recipes.unshift({
        ...d.recipes[1],
        name: "Проверка нового фото",
        id: "added",
        photo: "embedded:test",
      });
      return route.fulfill({ json: d });
    }
    if (payload.action === "photo")
      return route.fulfill({ json: { photo: data } });
    return route.continue();
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .locator(".entry")
    .first()
    .getByText("Проверка нового фото")
    .waitFor({ timeout: 16000 });
  await page.locator(".entry").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await shot("photo");
  await page.locator(".entry .original").first().waitFor({ timeout: 4000 });
  await page.locator(".entry").first().locator(".open").click();
  await page.locator(".stage .original").first().waitFor();
  assert(syncCount > 0);
  assert.deepEqual(errors, []);
  console.log(
    "Dark/light, 8 widths, margins, live update and embedded photo passed",
  );
} finally {
  await b.close();
}
