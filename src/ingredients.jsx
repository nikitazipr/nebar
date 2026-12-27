import { useEffect, useRef, useLayoutEffect } from "react";
import { haptic } from "./api";

const colors = [
  "#ff99b9",
  "#ffc17c",
  "#efe281",
  "#b8dc7c",
  "#7ed8c7",
  "#91caff",
  "#beaaff",
  "#f2a5e1",
  "#f69a81",
];
export function stepColor(i) {
  return colors[i % colors.length];
}

export function IngredientBar({ items, active, select }) {
  const ref = useRef(null);
  const current = items[active];
  useLayoutEffect(() => {
    if (!current) return;
    const bar = ref.current;
    const button = bar.querySelector('[aria-pressed="true"]');
    const tip = bar.querySelector(".ingredient-tip");
    function position() {
      const x = button.offsetLeft;
      const width = button.offsetWidth;
      const anchor = x + width / 2;
      const start = Math.max(
        0,
        Math.min(
          anchor - tip.offsetWidth / 2,
          bar.clientWidth - tip.offsetWidth,
        ),
      );
      bar.style.setProperty("--step-x", x + "px");
      bar.style.setProperty("--step-y", button.offsetTop + "px");
      bar.style.setProperty("--step-w", width + "px");
      bar.style.setProperty("--step-h", button.offsetHeight + "px");
      bar.style.setProperty("--tip-x", start + "px");
      bar.style.setProperty("--arrow", anchor - start + "px");
    }
    position();
    const panel = bar.closest("dialog,.detail");
    const top = tip.getBoundingClientRect().top;
    const gap = panel.getBoundingClientRect().top + 12 - top;
    if (gap > 0) panel.scrollTop -= gap;
    const observer = new ResizeObserver(position);
    observer.observe(bar);
    observer.observe(button);
    return () => observer.disconnect();
  }, [active, current]);
  useEffect(() => {
    if (!current) return;
    function outside(event) {
      if (!ref.current.contains(event.target)) select(null);
    }
    function escape(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        select(null);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [current, select]);
  return (
    <div
      className="ingredient-bar"
      role="group"
      aria-label="Порядок добавления по ТТК"
      ref={ref}
    >
      <div className="line">
        <h3>Состав</h3>
        <span>На 1 порцию</span>
      </div>
      <div className="ingredient-track">
        {items.map(([name, amount], i) => (
          <button
            type="button"
            className="ingredient-step"
            key={i}
            style={{ "--step": stepColor(i) }}
            aria-label={`Шаг ${i + 1}. ${name}, ${amount || "количество не указано"}`}
            aria-pressed={active === i}
            onClick={() => {
              select(active === i ? null : i);
              haptic();
            }}
          >
            {i + 1}
          </button>
        ))}
        {current && <div className="step-indicator" aria-hidden="true" />}
      </div>
      {current && (
        <div
          className="ingredient-tip"
          role="status"
          style={{ "--step": stepColor(active) }}
        >
          <div key={active} className="ingredient-value">
            <span>{current[0]}</span>
            <b>{current[1] || "Не указано"}</b>
          </div>
        </div>
      )}
    </div>
  );
}
