import React, { useEffect, useRef, useState } from "react";
import { Heart, X, ChevronDown } from "lucide-react";
import { IngredientBar, stepColor } from "./ingredients";
import { Presentation } from "./Presentation";
import { Calculator } from "./Calculator";
import { look } from "./style.js";
import { storage, save, haptic } from "./api.js";

export function useSaved(key, initial) {
  const [value, set] = useState(() => storage(key, initial));
  return [
    value,
    (v) => {
      save(key, v);
      set(v);
    },
  ];
}
export function Icon({ label, children, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="icon"
      {...rest}
    >
      {children}
    </button>
  );
}
export function Modal({ title, close, children, wide = false, cover = false }) {
  const ref = useRef(null),
    closing = useRef(false);
  function dismiss() {
    if (closing.current || ref.current.querySelector("dialog[open]")) return;
    closing.current = true;
    const el = ref.current;
    el.classList.add("closing");
    Promise.allSettled(el.getAnimations().map((a) => a.finished)).then(() => {
      el.close();
      close();
    });
  }
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    const back = window.Telegram?.WebApp?.BackButton;
    back?.show();
    back?.onClick(dismiss);
    return () => {
      back?.offClick(dismiss);
      if (!document.querySelector("dialog[open]")) back?.hide();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={cover ? "recipe-dialog" : wide ? "wide" : ""}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) dismiss();
      }}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          {!cover && <h2>{title}</h2>}
          <Icon label="Закрыть" onClick={dismiss}>
            <X />
          </Icon>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Favorite({ r, book }) {
  const on = book.favs.includes(r.id);
  return (
    <Icon
      label={(on ? "Убрать из избранного · " : "В избранное · ") + r.name}
      aria-pressed={on}
      onClick={() => {
        haptic();
        book.toggleFavorite(r.id);
      }}
    >
      <Heart fill={on ? "currentColor" : "none"} />
    </Icon>
  );
}
export function imagePath(r, full = false) {
  const { glass, tone, tea } = look(r);
  return (
    import.meta.env.BASE_URL +
    "drinks/" +
    (tea ? "tea" : glass) +
    "-" +
    tone +
    (full ? "-full" : "") +
    ".webp"
  );
}
export function Model({ r }) {
  const ref = useRef(),
    [ready, setReady] = useState(false),
    variant = look(r);
  useEffect(() => {
    const canvas = ref.current;
    let gone = false,
      dispose;
    setReady(false);
    if (!window.WebGL2RenderingContext || navigator.connection?.saveData)
      return;
    function fallback() {
      setReady(false);
    }
    canvas.addEventListener("webglcontextlost", fallback);
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      import("./scene.js")
        .then(({ mount }) => {
          if (!gone) {
            dispose = mount(canvas, variant, !variant.tea, () => {
              if (!gone) setReady(true);
            });
          }
        })
        .catch(fallback);
    });
    observer.observe(canvas);
    return () => {
      gone = true;
      observer.disconnect();
      dispose?.();
      canvas.removeEventListener("webglcontextlost", fallback);
    };
  }, [variant.glass, variant.tone, variant.tea]);
  return (
    <div
      className="model"
      role="img"
      aria-label={variant.tea ? "Чашка чая" : "Геккон на бокале"}
    >
      {!ready && <img src={imagePath(r, true)} alt="" />}
      <canvas ref={ref} aria-hidden="true" />
    </div>
  );
}
export function Categories({ list, value, change }) {
  return (
    <label className="select">
      <span>Категория</span>
      <select value={value} onChange={(e) => change(e.target.value)}>
        <option value="">Все напитки</option>
        {list.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
export function Notice({ error, again }) {
  return error ? (
    <div className="notice" role="alert">
      {error}
      {again && <button onClick={again}>Повторить</button>}
    </div>
  ) : null;
}
export function Contents({ r, terms = [], steps = false, label, calculate }) {
  const [active, select] = useState(null);
  const fields = [
    ["Метод", r.method],
    ["Посуда", r.glass],
    ["Гарнир", r.garnish],
  ].filter(([, v]) => v);
  return (
    <>
      {steps && (
        <IngredientBar
          label={label}
          calculate={calculate}
          items={r.items}
          active={active}
          select={select}
        />
      )}
      <dl className={steps ? "items ordered" : "items"}>
        {r.items.map(([name, dose], i) => (
          <div
            key={i}
            style={steps ? { "--step": stepColor(i) } : undefined}
            className={active === i ? "current" : undefined}
          >
            <dt>
              <span>
                <Highlight text={name} terms={terms} />
              </span>
            </dt>
            <dd>{dose || "Не указано"}</dd>
          </div>
        ))}
      </dl>
      {fields.length > 0 && (
        <dl className="facts">
          {fields.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.note && <div className="notice">{r.note}</div>}
    </>
  );
}
export const norm = (s) => s.toLowerCase().replaceAll("ё", "е");
export function Highlight({ text, terms }) {
  const s = norm(text),
    marked = new Set();
  for (const t of terms) {
    for (let i = s.indexOf(t); i >= 0; i = s.indexOf(t, i + t.length)) {
      for (let j = i; j < i + t.length; j++) marked.add(j);
    }
  }
  const parts = [];
  for (let i = 0; i < s.length;) {
    let end = i + 1;
    while (end < s.length && marked.has(i) === marked.has(end)) end++;
    parts.push(
      marked.has(i) ? (
        <mark key={i}>{text.slice(i, end)}</mark>
      ) : (
        text.slice(i, end)
      ),
    );
    i = end;
  }
  return parts;
}
export function Recipe(props) {
  return (
    <RecipeBody
      key={props.r.id + JSON.stringify(props.r.items) + props.r.yieldMl}
      {...props}
    />
  );
}
function RecipeBody({ r, book, terms = [] }) {
  const [calc, setCalc] = useState(null),
    [opened, show] = useState(false);
  return (
    <article className="recipe">
      <div className="stage">
        <div className="recipe-name">
          <h2>{r.name}</h2>
          <Favorite r={r} book={book} />
        </div>
        <Presentation r={r} key={r.id + r.photo + r.orbit} />
      </div>
      <div className="composition">
        <Contents
          key={calc?.label || "original"}
          steps
          label={calc?.label || (r.yieldMl ? r.yieldMl + " мл" : "")}
          calculate={() => show(true)}
          r={calc ? { ...r, items: calc.items } : r}
          terms={terms}
        />
        {calc?.unknown.length > 0 && (
          <p>Проверьте вручную позиции с пометкой «По ТТК».</p>
        )}
        {r.tags && <p className="tags">{r.tags}</p>}
        <div className="recipe-tools">
          <button onClick={() => show(true)}>Расчёт</button>
          {calc && <button onClick={() => setCalc(null)}>Сбросить</button>}
          {book.admin && <button onClick={() => book.edit(r)}>Изменить</button>}
        </div>
        {opened && (
          <Calculator
            r={r}
            value={calc}
            apply={setCalc}
            close={() => show(false)}
          />
        )}
      </div>
    </article>
  );
}
