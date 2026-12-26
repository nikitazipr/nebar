const hash = new URLSearchParams(location.hash.slice(1));
export const initData =
  hash.get("tgWebAppData") || window.Telegram?.WebApp?.initData || "";
if (initData && location.protocol !== "file:") {
  const sdk = document.createElement("script");
  sdk.src = "https://telegram.org/js/telegram-web-app.js";
  sdk.onload = () => {
    const tg = window.Telegram?.WebApp;
    tg?.ready();
    tg?.expand();
    window.dispatchEvent(new Event("telegram-ready"));
  };
  document.head.append(sdk);
}
export const haptic = () =>
  window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();
export function storage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
let device = storage("ng.device", null);
if (!device) {
  device = crypto.randomUUID().replaceAll("-", "");
  if (!save("ng.device", device)) device = null;
}
export async function api(action, data = {}, keepalive = false) {
  if (!device)
    throw Error(
      "Разрешите хранение данных на устройстве и откройте приложение снова.",
    );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const r = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, device, initData, ...data }),
      signal: controller.signal,
      keepalive,
    });
    const value = await r.json();
    if (!r.ok) {
      if (r.status === 403 || r.status === 401)
        window.dispatchEvent(new CustomEvent("locked", { detail: r.status }));
      throw Error(value.error || "Не удалось получить данные");
    }
    return value;
  } catch (e) {
    if (
      e.name === "AbortError" ||
      e instanceof TypeError ||
      e instanceof SyntaxError
    )
      throw Error(
        "Сервер не ответил. Проверьте соединение и повторите попытку.",
      );
    throw e;
  } finally {
    clearTimeout(timeout);
  }
}
