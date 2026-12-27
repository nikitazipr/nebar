import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync(".local", { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 360, height: 810 },
    colorScheme: "dark",
  });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const shot = (name) =>
    p.screenshot({
      animations: "disabled",
      path: ".local/access-" + name + ".png",
    });
  let state = "ok",
    member = {
      id: "session",
      uid: 1234567,
      name: "Иван Тестов",
      username: "example_user",
      state: "ok",
      created: 1790000000,
    };
  let submitted = false;
  await p.route("**/api", async (route) => {
    const data = route.request().postDataJSON();
    const send = (json, status = 200) => route.fulfill({ json, status });
    if (data.action === "open") {
      if (state === "ok")
        return send({
          uid: 1,
          admin: true,
          state,
          name: "Админ",
          recipes: [],
          version: "mock",
        });
      return send({ state, name: member.name });
    }
    if (data.action === "sync")
      return state === "ok"
        ? send({ version: "mock" })
        : send({ error: "Доступ закрыт" }, 403);
    if (data.action === "request") {
      submitted = data.name === member.name;
      return send({ state: "waiting", retryAt: 0, name: member.name });
    }
    if (data.action === "add") {
      assert.equal(data.telegramId, "12345678");
      member = {
        ...member,
        uid: Number(data.telegramId),
        name: data.name,
        state: "invited",
        username: "",
      };
    }
    if (data.action === "decide") {
      member.state = {
        kick: "kicked",
        ban: "banned",
        unban: "denied",
        ok: "ok",
      }[data.state];
    }
    return send({ members: [member], common: [], results: [] });
  });
  await p.goto("http://127.0.0.1:5173/");
  await click("Управление доступом");
  await p.getByText("@example_user").waitFor();
  for (const width of [320, 360, 390, 768, 900, 1280, 1440]) {
    await p.setViewportSize({ width, height: 810 });
    assert(
      await p
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "overflow " + width,
    );
  }
  await p.setViewportSize({ width: 360, height: 810 });
  await click("Завершить сессию");
  await p
    .getByRole("dialog", { name: "Завершить сессию?" })
    .getByRole("button", { name: "Завершить сессию" })
    .click();
  await p.getByText("Сессия завершена").waitFor();
  await click("Заблокировать · Иван Тестов");
  await click("Заблокировать");
  await p.getByText("Заблокирован", { exact: true }).waitFor();
  await click("Разблокировать");
  await p
    .getByRole("dialog", { name: "Снять блокировку?" })
    .getByRole("button", { name: "Разблокировать" })
    .click();
  await click("Одобрить");
  await p.getByText("Доступ открыт").waitFor();
  await click("Добавить");
  await p.getByLabel("Имя и фамилия").fill("Александр Тестов");
  await p.getByLabel("Telegram ID").fill("12345678");
  await shot("add");
  await click("Разрешить вход");
  await p.getByText("До первого входа").waitFor();
  await click("Закрыть");
  state = "kicked";
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.getByRole("heading", { name: "Сессия завершена" }).waitFor();
  await click("Запросить снова");
  await p.getByText("Заявка отправлена").waitFor();
  assert(submitted);
  await click("Запросить снова");
  await p.getByText("Повторная заявка").waitFor();
  await shot("retry");
  state = "banned";
  await p.reload();
  await p.getByText("Доступ заблокирован").waitFor();
  assert.equal(await p.locator("form").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Admin actions, blocked sessions, retry and mobile widths passed",
  );
} finally {
  await b.close();
}
