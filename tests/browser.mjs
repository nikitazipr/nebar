import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync(".local", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = async (name) => {
    await button(name).click();
  };
  const shot = async (name) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: ".local/" + name + ".png" });
  };
  await page.goto("http://127.0.0.1:5173/");
  await page.locator(".entry").first().waitFor();
  await page.waitForTimeout(1500);
  await shot("desk");
  const count = await page.locator(".entry").count();
  assert(count > 0);
  await click("Лимонады");
  assert((await page.locator(".entry").count()) < count);
  await click("Все");
  await page.getByRole("searchbox").fill("bacardi лимон");
  assert((await page.locator(".entry").count()) > 0);
  await click("Очистить поиск");
  const favorite = page.locator(".entry .icon").first();
  const initiallySaved =
    (await favorite.getAttribute("aria-pressed")) === "true";
  const selectedCount = await page
    .locator('.entry .icon[aria-pressed="true"]')
    .count();
  async function toggle() {
    const done = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api") &&
        r.request().postDataJSON()?.action === "favorite",
    );
    await favorite.click();
    assert.equal((await done).status(), 200);
  }
  if (!initiallySaved) await toggle();
  await click("Избранное");
  assert.equal(
    await page.locator(".entry").count(),
    selectedCount + (initiallySaved ? 0 : 1),
  );
  await click("Избранное");
  if (!initiallySaved) await toggle();
  assert.equal(await button("Рассмотреть в 3D").count(), 0);
  await page.locator(".detail .stage img").first().waitFor();
  await click("3D");
  await page.locator(".detail .stage canvas").waitFor();
  await page.locator(".detail .ingredient-step").first().click();
  await page.locator(".detail .ingredient-tip").waitFor();
  await shot("desktop-step");
  await page.keyboard.press("Escape");
  await page.locator(".detail .ingredient-tip").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("phone");
  await page.locator(".open").first().click();
  await page.getByRole("dialog").waitFor();
  await shot("recipe");
  await click("Закрыть");
  await click("Учёба");
  await click("Показать состав");
  await click("Не знал");
  await button("Показать состав").waitFor();
  await click("Тест");
  await click("Начать тест");
  await click("Начать");
  await page.locator(".clock").waitFor();
  await shot("quiz");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.getByText("Тест прерван").waitFor();
  await click("Результаты");
  await page.getByText("Прерван", { exact: true }).first().waitFor();
  await click("Управление доступом");
  await click("Попытки");
  await click("Закрыть");
  await click("Книга");
  await page.setViewportSize({ width: 320, height: 640 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log("Browser checks passed, recipes:", count);
} finally {
  await browser.close();
}
