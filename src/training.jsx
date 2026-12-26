import React, { useEffect, useState, useRef } from "react";
import { RotateCcw, Timer } from "lucide-react";
import { Photo } from "./photos";
import { api, haptic } from "./api";
import {
  useSaved,
  Modal,
  Categories,
  Model,
  Notice,
  Contents,
  Icon,
  imagePath,
} from "./ui";

export function Study({ book }) {
  const [stats, save] = useSaved("ng.study." + book.uid, {});
  const [category, set] = useState(""),
    [id, pick] = useState(""),
    [flipped, flip] = useState(false),
    [reset, ask] = useState(false);
  const pool = book.recipes.filter((r) => !category || category === r.cat);
  const r = pool.find((r) => r.id === id) || pool[0];
  if (!r) return <h1>Пока нет рецептов</h1>;
  const known = pool.filter((x) => stats[x.id] > 0).length;
  function next(ok) {
    const scores = {
      ...stats,
      [r.id]: ok ? Math.max(0, stats[r.id] || 0) + 1 : -1,
    };
    save(scores);
    haptic();
    const rest = pool.filter((x) => x !== r);
    const weights = rest.map((x) =>
      scores[x.id] < 0 ? 6 : 3 / (1 + 2 * (scores[x.id] || 0)),
    );
    let n = Math.random() * weights.reduce((a, b) => a + b, 0);
    pick((rest.find((_, i) => (n -= weights[i]) < 0) || r).id);
    flip(false);
  }
  return (
    <section className="narrow">
      <div className="line">
        <h1>Учёба</h1>
        <Icon label="Сбросить прогресс" onClick={() => ask(true)}>
          <RotateCcw />
        </Icon>
      </div>
      <Categories
        list={book.cats}
        value={category}
        change={(c) => {
          set(c);
          pick("");
          flip(false);
        }}
      />
      <div className="line">
        <span>
          Знаю {known} из {pool.length}
        </span>
        <progress max={pool.length} value={known} />
      </div>
      <div className="study face" key={r.id + flipped}>
        {!flipped && (
          <Photo r={r} key={r.id + r.photo}>
            <Model r={r} />
          </Photo>
        )}
        <h2>{r.name}</h2>
        {flipped ? (
          <>
            <Contents r={r} />
            <div className="choice">
              <button onClick={() => next(false)}>Не знал</button>
              <button className="primary" onClick={() => next(true)}>
                Знал
              </button>
            </div>
          </>
        ) : (
          <button className="primary" onClick={() => flip(true)}>
            Показать состав
          </button>
        )}
      </div>
      {reset && (
        <Modal title="Сбросить прогресс?" close={() => ask(false)}>
          <p>
            Все карточки снова будут незнакомыми. Результаты тестов сохранятся.
          </p>
          <button
            className="primary"
            onClick={() => {
              save({});
              ask(false);
            }}
          >
            Сбросить
          </button>
        </Modal>
      )}
    </section>
  );
}

export function Quiz({ book, lock }) {
  const [category, set] = useState(""),
    [ask, confirm] = useState(""),
    [q, update] = useState(null),
    [time, tick] = useState(20);
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const current = useRef(null),
    sending = useRef(false),
    hidden = useRef(false);
  function publish(data) {
    current.current = data?.choices ? data : null;
    lock(!!current.current);
    update(data);
    tick(data?.seconds || 20);
  }
  function abort() {
    hidden.current = true;
    const attempt = current.current;
    if (!attempt) return;
    publish({ status: "interrupted" });
    confirm("");
    api("stop", { id: attempt.id }, true).catch((e) => fail(e.message));
  }
  async function send(choice) {
    if (sending.current) return;
    const prev = current.current;
    if (!prev) hidden.current = false;
    sending.current = true;
    wait(true);
    fail("");
    lock(true);
    confirm("");
    try {
      const data = prev
        ? await api("answer", { id: prev.id, step: prev.step, choice })
        : await api("start", { category });
      if (hidden.current) {
        if (data.choices && !prev) await api("stop", { id: data.id }, true);
        publish({ status: "interrupted" });
      } else publish(data);
    } catch (e) {
      fail(e.message);
      if (prev) abort();
      else lock(false);
    } finally {
      sending.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) abort();
    };
    const tg = window.Telegram?.WebApp;
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", abort);
    tg?.onEvent("deactivated", abort);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", abort);
      tg?.offEvent("deactivated", abort);
    };
  }, []);
  useEffect(() => {
    if (!q?.choices) return;
    const end = performance.now() + (q.deadline - q.now) * 1000;
    const id = setInterval(() => {
      const t = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      tick(t);
      if (!t && current.current === q) {
        clearInterval(id);
        send(-1);
      }
    }, 150);
    return () => clearInterval(id);
  }, [q]);
  return (
    <section className="narrow">
      <h1>Тест</h1>
      <Notice error={error} />
      {!q ? (
        <>
          <Categories list={book.cats} value={category} change={set} />
          <div className="study">
            <Model
              r={book.recipes.find((r) => !category || r.cat === category)}
            />
            <h2>Состав и дозировки</h2>
            <p>
              До 10 вопросов. На каждый — 20 секунд. Если свернуть приложение,
              попытка прервётся.
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => confirm("start")}
            >
              {busy ? "Готовим вопросы…" : "Начать тест"}
            </button>
          </div>
        </>
      ) : q.choices ? (
        <div className="study">
          <div className="line">
            <span>
              Вопрос {q.step + 1} из {q.total}
            </span>
            <strong>
              <Timer /> {time} с
            </strong>
          </div>
          <h2>{q.title}</h2>
          <div
            className="track"
            role="progressbar"
            aria-label="Осталось секунд"
            aria-valuenow={time}
            aria-valuemax={q.seconds}
          >
            <div
              className="clock"
              style={{ transform: "scaleX(" + time / q.seconds + ")" }}
            />
          </div>

          <p>{q.prompt}</p>
          {q.choices.map((s, i) => (
            <button
              className="option"
              key={q.step + "-" + i}
              onClick={() => send(i)}
              disabled={busy}
            >
              {s}
            </button>
          ))}
          <button
            className="plain"
            disabled={busy}
            onClick={() => confirm("stop")}
          >
            Прервать тест
          </button>
        </div>
      ) : (
        <div className="study">
          <h2>
            {q.status === "done"
              ? "Верно " + q.score + " из " + q.total
              : "Тест прерван"}
          </h2>
          {q.errors?.length > 0 && (
            <p>Повторите рецепты — {q.errors.join(", ")}</p>
          )}
          <button className="primary" onClick={() => publish(null)}>
            К новому тесту
          </button>
        </div>
      )}
      {ask && (
        <Modal
          title={ask === "start" ? "Начать тест?" : "Прервать тест?"}
          close={() => confirm("")}
        >
          <p>
            {ask === "start"
              ? "Отсчёт начнётся с первого вопроса."
              : "В результатах останется отметка о прерывании."}
          </p>
          <button
            className="primary"
            onClick={() => (ask === "start" ? send() : abort())}
          >
            {ask === "start" ? "Начать" : "Прервать"}
          </button>
        </Modal>
      )}
    </section>
  );
}

function Table({ rows, admin }) {
  if (!rows.length) return <p className="empty">Ещё нет попыток</p>;
  return (
    <div className="results">
      {rows.map((r, i) => (
        <div className="result" key={i}>
          <div className="line">
            <span>
              {admin && (
                <b>
                  {r.name} · {r.uid}
                  <br />
                </b>
              )}
              {new Date(r.started * 1000).toLocaleString("ru", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </span>
            <strong>
              {r.status === "done"
                ? Math.round((100 * r.score) / r.total) +
                  "% · " +
                  r.score +
                  " из " +
                  r.total
                : "Прерван"}
            </strong>
          </div>
          {!!r.errors.length && <small>Ошибки — {r.errors.join(", ")}</small>}
        </div>
      ))}
    </div>
  );
}
export function Results() {
  const [rows, set] = useState(null),
    [issue, fail] = useState("");
  function load() {
    fail("");
    api("history")
      .then((v) => set(v.results))
      .catch((e) => fail(e.message));
  }
  useEffect(load, []);
  const last =
    rows
      ?.filter((r) => r.status === "done")
      .slice(0, 10)
      .reverse() || [];
  const pts = last
    .map(
      (r, i) =>
        (i * 300) / (last.length - 1) + " " + (82 - (80 * r.score) / r.total),
    )
    .join(" ");
  return (
    <section className="narrow">
      <h1>Результаты</h1>
      <Notice error={issue} again={load} />
      {last.length > 1 && (
        <div className="trend">
          <h3>Точность ответов</h3>
          <svg
            viewBox="0 0 300 86"
            role="img"
            aria-label="Доля правильных ответов в последних тестах"
          >
            <defs>
              <linearGradient id="fade" x2="0" y2="1">
                <stop stopColor="#c44988" stopOpacity=".52" />
                <stop offset="1" stopColor="#c44988" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon fill="url(#fade)" points={"0 86 " + pts + " 300 86"} />
            <polyline
              points={pts}
              stroke="#a52b68"
              strokeWidth="2"
              fill="none"
            />
          </svg>
        </div>
      )}
      {rows ? <Table rows={rows} /> : !issue && <p>Загружаем попытки…</p>}
    </section>
  );
}
export function Admin() {
  const [data, set] = useState(null),
    [issue, fail] = useState(""),
    [tab, choose] = useState(0),
    [member, ask] = useState(null),
    [busy, wait] = useState(false);
  async function load(action = "admin", params = {}) {
    wait(true);
    fail("");
    try {
      const d = await api(action, params);
      if (action === "export") fail("Выгружено попыток — " + d.count);
      else set(d);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
      ask(null);
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <div className="filters">
        {["Доступ", "Попытки", "Ошибки"].map((t, i) => (
          <button key={t} aria-pressed={tab === i} onClick={() => choose(i)}>
            {t}
          </button>
        ))}
      </div>
      <Notice error={issue} />
      {data && tab === 0 && (
        <>
          {!data.members.length && <p>Заявок пока нет</p>}
          {data.members.map((m) => (
            <div className="result" key={m.id}>
              <div className="line">
                <strong>{m.name}</strong>
                <small>
                  {
                    {
                      waiting: "Ждёт решения",
                      denied: "Закрыт",
                      ok: "Одобрен",
                    }[m.state]
                  }
                </small>
              </div>
              <p>
                ID {m.uid} · {new Date(m.created * 1000).toLocaleString("ru")}
              </p>
              <div className="choice">
                {m.state !== "denied" && (
                  <button disabled={busy} onClick={() => ask(m)}>
                    {m.state === "ok" ? "Отозвать" : "Отклонить"}
                  </button>
                )}
                {m.state !== "ok" && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => load("decide", { id: m.id, state: "ok" })}
                  >
                    Одобрить
                  </button>
                )}
              </div>
            </div>
          ))}
        </>
      )}
      {member && (
        <Modal title="Закрыть доступ?" close={() => ask(null)}>
          <p>
            {member.name} больше не сможет открыть книгу на этом устройстве.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => load("decide", { id: member.id, state: "denied" })}
          >
            Закрыть доступ
          </button>
        </Modal>
      )}
      {data && tab === 1 && (
        <>
          {data.canExport && (
            <button onClick={() => load("export")} disabled={busy}>
              Выгрузить в Google Таблицы
            </button>
          )}
          <Table admin rows={data.results} />
        </>
      )}
      {data &&
        tab === 2 &&
        (!data.common.length ? (
          <p>Ошибок пока нет</p>
        ) : (
          data.common.map(([n, num]) => (
            <div className="line result" key={n}>
              {n}
              <b>{num}</b>
            </div>
          ))
        ))}
      <button className="plain" disabled={busy} onClick={() => load()}>
        {busy ? "Загрузка…" : "Обновить"}
      </button>
    </>
  );
}
