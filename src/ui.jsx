import React, { useEffect, useRef, useState } from "react";
import { Heart, X, ChevronDown, Expand } from "lucide-react";
import { IngredientBar, stepColor } from "./ingredients";
import { Photo } from "./photos";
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
  const { glass, tone } = look(r);
  return (
    import.meta.env.BASE_URL +
    "drinks/" +
    glass +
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
            dispose = mount(canvas, variant, true, () => {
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
  }, [variant.glass, variant.tone]);
  return (
    <div className="model" role="img" aria-label="Геккон на бокале">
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
export function Contents({ r, terms = [], steps = false }) {
  const [active, select] = useState(null);
  const fields = [
    ["Метод", r.method],
    ["Посуда", r.glass],
    ["Гарнир", r.garnish],
  ].filter(([, v]) => v);
  return (
    <>
      {steps && (
        <IngredientBar items={r.items} active={active} select={select} />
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
export function Recipe({ r, book, terms = [] }) {
  const [zoom, setZoom] = useState(false);
  return (
    <article className="recipe">
      <div className={/^\S{8,11}$/u.test(r.name) ? "stage single" : "stage"}>
        <div className="recipe-name">
          <h2 className={r.name.length <= 13 ? "short-title" : undefined}>
            {r.name}
          </h2>
          <div className="actions">
            <Favorite r={r} book={book} />
            <Icon label="Рассмотреть в 3D" onClick={() => setZoom(true)}>
              <Expand />
            </Icon>
          </div>
        </div>
        {!zoom && (
          <Photo r={r} key={r.id + r.photo}>
            <Model r={r} />
          </Photo>
        )}
      </div>
      <div className="composition">
        <div className="line">
          <h3>Состав</h3>
          <span>На 1 порцию</span>
        </div>
        <Contents
          key={r.id + JSON.stringify(r.items)}
          steps
          r={r}
          terms={terms}
        />
      </div>
      {zoom && (
        <Modal title={r.name} close={() => setZoom(false)} wide>
          <div className="zoom">
            <Model r={r} />
          </div>
        </Modal>
      )}
    </article>
  );
}
