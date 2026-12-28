import { useEffect, useRef, useLayoutEffect } from "react";
import { SlidersHorizontal } from "lucide-react";
import { haptic } from "./api";

const colors = [
  "#cf9090",
  "#dfb07d",
  "#e3ce85",
  "#acba82",
  "#82b8a8",
  "#89acc8",
  "#aa9ec9",
  "#c598b8",
  "#d29775",
];
export function stepColor(i) {
  return colors[i % colors.length];
}

export function IngredientBar({ items, active, select, label, calculate }) {
  const ref = useRef(null);
  const current = items[active];
  useLayoutEffect(() => {
    if (!current) return;
    const bar = ref.current;
    const button = bar.querySelector('[aria-pressed="true"]');
    const tip = bar.querySelector(".ingredient-tip");
    function position() {
      const track = button.parentElement.getBoundingClientRect();
      const segment = button.getBoundingClientRect();
      const centerX = segment.left - track.left + segment.width / 2;
      const anchor = track.left - bar.getBoundingClientRect().left + centerX;
      const centerY = segment.top - track.top + segment.height / 2;
      const start = Math.max(
        0,
        Math.min(
          anchor - tip.offsetWidth / 2,
          bar.clientWidth - tip.offsetWidth,
        ),
      );
      bar.style.setProperty("--step-x", centerX + "px");
      bar.style.setProperty("--step-y", centerY + "px");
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
        <button
          className="portion"
          aria-label="Рассчитать объём"
          onClick={calculate}
        >
          <span>{label || "На 1 порцию"}</span>
          <SlidersHorizontal size={16} />
        </button>
      </div>
      <div className="ingredient-track" style={{ "--steps": items.length }}>
        {items.map(([name, amount], i) => (
          <button
            type="button"
            className="ingredient-step"
            key={i}
            style={{ "--step": stepColor(i) }}
            aria-label={`${name}, ${amount || "количество не указано"}`}
            aria-pressed={active === i}
            onClick={() => {
              select(active === i ? null : i);
              haptic();
            }}
          />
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
