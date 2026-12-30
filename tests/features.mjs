import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { portion, batchSizes } from "../src/portion.js";
import { appearance } from "../src/still.js";
assert.deepEqual(batchSizes("600"), ["300", "600", "900", "1200"]);
assert.deepEqual(
  portion(
    [
      ["A", "125"],
      ["B", " 12,5 "],
      ["C", "20 гр"],
    ],
    "900",
    "600",
  ).items,
  [
    ["A", "187.5"],
    ["B", "18.75"],
    ["C", "30 гр"],
  ],
);
assert.equal(portion([["A", "1"]], "200", "600").items[0][1], "1/3");
assert.equal(portion([["A", "1"]], "300", "0"), null);
const cup = appearance({
  name: "Чай",
  glass: "Айриш",
  garnish: "Лимон",
  method: "Без льда",
});
assert.equal(cup.type, "irish");
assert.equal(cup.fruit, "lemon");
assert.equal(cup.ice, "none");
assert.equal(
  appearance({ name: "Тест", glass: "Гибралтар" }).type,
  "gibraltar",
);
assert.equal(
  appearance({ name: "Тест", items: [["Лимон", "1 г (1 слайс)"]] }).fruit,
  "lemon",
);
assert.equal(portion([["A", "1 мл"]], "1", "3").items[0][1], "1/3 мл");
assert.deepEqual(
  portion(
    [
      ["A", "1.25 мл"],
      ["B", "3 гр (1 слайс)"],
    ],
    "2",
    "1",
  ).items,
  [
    ["A", "2.5 мл"],
    ["B", "6 гр (2 слайс)"],
  ],
);
assert.equal(portion([["A", "1-2 г"]], "3", "1").unknown.length, 1);
const dir = mkdtempSync(join(tmpdir(), "book-test-"));
const py =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
const handle = `import sys,json,os
from pathlib import Path
from server import core,menu
os.environ["ADMIN_ID"]="12345"
core.LOCAL=Path(sys.argv[1])
source=[dict(id="aa",name="Amber Test",cat="Коктейли",photo="",garnish="",glass="",method="Билд",note="",tags="баланс",items=[["Bacardi Blanca","20 мл"],["Вода","30 мл"]]),dict(id="bb",name="Чай",cat="Чаи",photo="",garnish="",glass="",method="",note="",items=[["Вода","30 мл"]])]
core.recipes=lambda local:source
core.snapshot=lambda:(0,source,{},"1")
print(json.dumps(core.dispatch(json.load(sys.stdin),local=True)))`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 860 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(7000);
  await p.route("**/api", async (route) => {
    const body = execFileSync(py, ["-c", handle, dir], {
      input: route.request().postData(),
      encoding: "utf8",
      env: { ...process.env, PYTHONUTF8: "1" },
    });
    await route.fulfill({ contentType: "application/json", body });
  });
  const shot = (name) => p.screenshot({ path: ".local/" + name + ".png" });
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  const input = (name) => p.getByLabel(name, { exact: true });
  await p.goto("http://127.0.0.1:5173");
  const box = p.getByRole("searchbox");
  for (const q of ["ром", "бакарди", "at", "balans"]) {
    await box.fill(q);
    assert.equal(await p.locator(".entry").count(), 1);
  }
  await p.locator(".entry .open").first().click();
  await p.locator("dialog .still img").evaluate((el) => el.decode());
  assert.equal(await p.locator("dialog canvas").count(), 0);
  await click("360°");
  await p.waitForFunction(
    () =>
      document.querySelector("dialog .orbit canvas")?.width > 0 &&
      document
        .querySelector("dialog .orbit [aria-busy]")
        ?.getAttribute("aria-busy") === "false",
  );
  await click("Вращать");
  await p.waitForTimeout(550);
  await click("Пауза");
  await shot("spin");
  await click("2D");
  await click("3D");
  await click("Рассчитать объём");
  await click("Объём");
  await input("Нужный объём, мл").fill("500");
  await shot("calculation");
  await click("Показать в рецепте");
  assert.equal(
    await p.locator("dialog .items dd").first().textContent(),
    "200 мл",
  );
  await click("Закрыть");
  await click("ПФ");
  await click("Добавить ПФ");
  await input("Название").fill("Тестовая заготовка");
  await input("Ингредиент 1").fill("Сахар");
  await input("Количество 1").fill("120");
  await click("Ингредиент");
  await input("Ингредиент 2").fill("Ягоды");
  await input("Количество 2").fill("480");
  await input("Выход, мл").fill("600");
  await shot("editor");
  await click("Сохранить");
  await click("Карточка · Тестовая заготовка");
  await p.locator("img.card-print").waitFor();
  await shot("card");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await p.locator(".entry .open").first().click();
  await click("Рассчитать объём");
  for (const n of [300, 600, 900, 1200, 450]) {
    assert.equal(await input("Исходный выход, мл").inputValue(), "600");
    if (n === 450) await input("Нужный объём, мл").fill(String(n));
    else await click(String(n));
    const expected = [String(n / 5), String((n * 4) / 5)];
    assert.deepEqual(
      await p.locator(".calc .items dd").allTextContents(),
      expected,
    );
    if (n === 900) await shot("prep-scale");
    await click("Показать в рецепте");
    assert.deepEqual(
      await p.locator("dialog .items dd").allTextContents(),
      expected,
    );
    assert.equal(
      await p.locator("dialog .portion span").textContent(),
      n + " мл",
    );
    await click("Рассчитать объём");
  }
  await click("Сбросить расчёт");
  assert.deepEqual(await p.locator("dialog .items dd").allTextContents(), [
    "120",
    "480",
  ]);
  await click("Изменить");
  await input("Название").fill("Заготовка два");
  await click("Сохранить");
  await click("Изменить · Заготовка два");
  await click("Удалить позицию");
  await click("Подтвердить");
  await p.locator("summary").click();
  await click("Вернуть");
  await btn("Изменить · Заготовка два").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Search, spin, calculator, CMS, card, PF, delete and restore passed",
  );
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
