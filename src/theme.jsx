import { Moon, Sun } from "lucide-react";
import { storage, save } from "./api";
import { useSyncExternalStore } from "react";

const media = matchMedia("(prefers-color-scheme: dark)");
const params = new URLSearchParams(location.hash.slice(1));
let initialColor;
try {
  initialColor = JSON.parse(params.get("tgWebAppThemeParams"))?.bg_color;
} catch {}
function telegramDark() {
  const mode = window.Telegram?.WebApp?.colorScheme;
  if (mode) return mode === "dark";
  if (!/^#[0-9a-f]{6}$/i.test(initialColor)) return media.matches;
  const [r, g, b] = initialColor
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 128;
}
const listeners = new Set();
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
function apply() {
  const theme =
    storage("ng.theme", null) || (telegramDark() ? "dark" : "light");
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const bg = theme === "dark" ? "#0b0b0a" : "#f2f1ec";
  const header = theme === "dark" ? "#191918" : "#fffefa";
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", bg);
  const tg = window.Telegram?.WebApp;
  if (tg?.isVersionAtLeast("6.9")) {
    tg.setHeaderColor(header);
    tg.setBackgroundColor(bg);
    if (tg.isVersionAtLeast("7.10")) tg.setBottomBarColor(header);
  }
  listeners.forEach((fn) => fn());
}
media.addEventListener("change", apply);
window.addEventListener("telegram-ready", () => {
  window.Telegram?.WebApp?.onEvent("themeChanged", apply);
  apply();
});
apply();
export function ThemeButton() {
  const theme = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme,
  );
  const dark = theme === "dark";
  const label = dark ? "Светлая тема" : "Тёмная тема";
  return (
    <button
      type="button"
      className="icon theme"
      aria-label={label}
      title={label}
      onClick={() => {
        save("ng.theme", dark ? "light" : "dark");
        apply();
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
