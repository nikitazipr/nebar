import React, { useState } from "react";
import { Modal } from "./ui";
import { portion, liquidSum, batchSizes } from "./portion";

export function Calculator({ r, value, apply, close }) {
  const [mode, change] = useState(value?.mode || (r.prep ? "ml" : "count"));
  const [count, setCount] = useState(value?.count || "1");
  const sum = liquidSum(r.items);
  const [base, setBase] = useState(
    value?.base || String(r.yieldMl || (r.prep ? "" : sum)),
  );
  const [target, setTarget] = useState(value?.target || "1000");
  const ml = mode === "ml";
  const calc = portion(r.items, ml ? target : count, ml ? base : "1");
  const label = ml ? target + " мл" : count + " порц.";
  const batches = r.prep && ml ? batchSizes(base) : [];
  const quick = !ml
    ? [1, 2, 5, 10]
    : batches.length
      ? batches
      : [250, 500, 1000, 2000];
  return (
    <Modal title="Расчёт состава" close={close}>
      <div className="calc">
        <p>{r.name}</p>
        <div className="filters">
          {[
            ["count", "Порции"],
            ["ml", "Объём"],
          ].map(([key, text]) => (
            <button
              key={key}
              aria-pressed={key === mode}
              onClick={() => change(key)}
            >
              {text}
            </button>
          ))}
        </div>
        {ml ? (
          <>
            <label>
              Исходный выход, мл
              <input
                inputMode="decimal"
                value={base}
                placeholder="Измеренный выход"
                onChange={(e) => setBase(e.target.value)}
              />
            </label>
            {!r.yieldMl && (
              <small>
                {sum && !r.prep
                  ? "Сумма указанных жидкостей — " +
                    sum +
                    " мл. Проверьте фактический выход."
                  : "Укажите выход одной закладки."}
              </small>
            )}
            <label>
              Нужный объём, мл
              <input
                inputMode="decimal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          </>
        ) : (
          <label>
            Количество порций
            <input
              inputMode="decimal"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
        )}
        <div className="quick">
          {quick.map((n) => (
            <button
              key={n}
              aria-pressed={String(n) === (ml ? target : count)}
              onClick={() => (ml ? setTarget : setCount)(String(n))}
            >
              {n}
            </button>
          ))}
        </div>
        {calc ? (
          <>
            <dl
              className="items"
              aria-live="polite"
              aria-label={"Состав на " + label}
            >
              {calc.items.map(([n, d], i) => (
                <div key={i}>
                  <dt>{n}</dt>
                  <dd>{d}</dd>
                </div>
              ))}
            </dl>
            {calc.unknown.length > 0 && (
              <p>Позиции с пометкой «По ТТК» проверьте вручную.</p>
            )}
          </>
        ) : (
          <p role="alert">
            {ml && !base.trim()
              ? "Укажите исходный выход в мл."
              : "Введите число больше нуля."}
          </p>
        )}
        <button
          className="primary"
          disabled={!calc}
          onClick={() => {
            apply({ mode, count, base, target, label, ...calc });
            close();
          }}
        >
          Показать в рецепте
        </button>
        <button
          className="plain"
          onClick={() => {
            apply(null);
            close();
          }}
        >
          Сбросить расчёт
        </button>
      </div>
    </Modal>
  );
}
