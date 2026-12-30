import { searchFor } from "./search";
import React, { useEffect, useRef, useState } from "react";
import {
  Search,
  BookOpen,
  FlaskConical,
  Layers,
  ClipboardCheck,
  ChartNoAxesColumn,
  ShieldCheck,
  Heart,
  X,
  ArrowDownAZ,
  ArrowUpZA,
  SlidersHorizontal,
  Check,
  ChevronRight,
} from "lucide-react";
import { api, initData, haptic } from "./api";
import {
  Favorite,
  Icon,
  Highlight,
  Modal,
  Model,
  Notice,
  Recipe,
  norm,
} from "./ui";
import { Study, Quiz, Results, Admin } from "./training";
import "./main.css";
import { useLibrary } from "./library";
import { ThemeButton } from "./theme";
import { stillPath, withPhotos } from "./still";
import { Photo } from "./photos";

const tabs = [
  ["Книга", BookOpen],
  ["Учёба", Layers],
  ["Тест", ClipboardCheck],
  ["Результаты", ChartNoAxesColumn],
  ["ПФ", FlaskConical],
];
function Logo() {
  return (
    <div className="logo">
      <img
        src={import.meta.env.BASE_URL + "mark.svg"}
        width="100"
        height="53"
        alt="NE GORCHIT"
      />
    </div>
  );
}
function Gate({ session, setSession, reload, error }) {
  const state = session?.state;
  return (
    <main className="gate">
      <div className="line">
        <Logo />
        <ThemeButton />
      </div>
      <div className="gate-art">
        <Model />
      </div>
      {["new", "denied", "retry"].includes(state) ? (
        <AccessRequest session={session} setSession={setSession} />
      ) : state === "external" ? (
        <a className="primary" href="https://t.me/ngbartenderbot?start=book">
          Открыть книгу в Telegram
        </a>
      ) : state ? (
        <AccessStatus
          session={session}
          reload={reload}
          retry={() => setSession({ ...session, state: "retry" })}
        />
      ) : error ? (
        <Notice error={error} again={reload} />
      ) : (
        <p role="status">Открываем книгу…</p>
      )}
    </main>
  );
}
function EmptyPrep({ admin, manage }) {
  return (
    <div className="empty">
      <h2>Пока нет заготовок</h2>
      <p>Здесь появятся позиции категории «ПФ» и заготовки из редактора.</p>
      {admin && <button onClick={manage}>Добавить ПФ</button>}
    </div>
  );
}
function Catalog({ book, filter, setFilter, prep, manage }) {
  const { recipes, cats, favs } = book;
  const { query, cat, fav, order } = filter;
  const patch = (v) => setFilter({ ...filter, ...v });
  const [modal, setModal] = useState(null),
    [selected, pick] = useState(null);
  const input = useRef(),
    list = useRef(),
    right = useRef();
  const terms = norm(query).split(/\s+/).filter(Boolean);
  const matches = searchFor(query);
  const pool = recipes.filter(
    (r) =>
      Boolean(r.prep) === prep && (!fav || favs.includes(r.id)) && matches(r),
  );
  const categories = cats.filter((cat) =>
    recipes.some((r) => r.cat === cat && Boolean(r.prep) === prep),
  );
  const chosen = categories.includes(cat) ? cat : "";
  const shown = pool.filter((r) => !chosen || r.cat === chosen);
  if (query && !order)
    shown.sort(
      (a, b) =>
        Number(norm(b.name).startsWith(norm(query))) -
        Number(norm(a.name).startsWith(norm(query))),
    );
  if (order)
    shown.sort(
      (a, b) => order * a.name.localeCompare(b.name, "ru", { numeric: true }),
    );
  const active = shown.find((r) => r.id === selected) || shown[0];
  useEffect(() => {
    list.current.scrollTop = 0;
  }, [query, cat, fav, order]);
  useEffect(() => {
    if (right.current) right.current.scrollTop = 0;
  }, [active?.id]);
  function open(r) {
    pick(r.id);
    if (location.protocol !== "file:")
      api("view", { id: r.id }, true).catch(() => {});
    haptic();
    if (matchMedia("(max-width: 800px)").matches) setModal("recipe");
  }
  const labels = ["По меню", "От А до Я", "От Я до А"];
  return (
    <div className="catalog">
      <section className="directory">
        <div className="book-top">
          <h1>
            {fav ? "Избранное" : prep ? "Полуфабрикаты" : "Книга рецептов"}{" "}
            <sup>{shown.length}</sup>
          </h1>
          <Icon
            label="Избранное"
            aria-pressed={fav}
            onClick={() => patch({ fav: !fav, cat: "" })}
          >
            <Heart fill={fav ? "currentColor" : "none"} />
          </Icon>
        </div>
        <div className="search">
          <Search />
          <input
            type="search"
            aria-label="Поиск по книге"
            value={query}
            ref={input}
            placeholder="Название, ингредиент или тег"
            onChange={(e) => patch({ query: e.target.value })}
          />
          {query && (
            <Icon
              label="Очистить поиск"
              onClick={() => {
                patch({ query: "" });
                input.current.focus();
              }}
            >
              <X />
            </Icon>
          )}
          <Icon
            label="Сортировка"
            aria-pressed={!!order}
            onClick={() => setModal("sort")}
          >
            {order === 1 ? (
              <ArrowDownAZ />
            ) : order === -1 ? (
              <ArrowUpZA />
            ) : (
              <SlidersHorizontal />
            )}
          </Icon>
        </div>
        <div className="filters">
          {["", ...categories].map((c) => (
            <button
              key={c}
              aria-pressed={chosen === c}
              onClick={() => {
                patch({ cat: c });
                haptic();
              }}
            >
              {c || "Все"}
            </button>
          ))}
        </div>
        <div className="list" ref={list}>
          {shown.map((r) => (
            <div
              key={r.id}
              className={"entry " + (active === r ? "selected" : "")}
            >
              <button
                className="open"
                onClick={() => open(r)}
                aria-current={active === r ? "true" : undefined}
              >
                <Photo thumbnail r={r} key={r.photo}>
                  <picture>
                    {shown[0] === r && (
                      <source
                        media="(max-width: 800px)"
                        srcSet={stillPath(r)}
                      />
                    )}
                    <img
                      src={stillPath(r, true)}
                      alt=""
                      width="56"
                      height="64"
                      loading="lazy"
                    />
                  </picture>
                </Photo>
                <span>
                  <strong>
                    <Highlight text={r.name} terms={terms} />
                  </strong>
                  <small>
                    {terms.length ? (
                      <Highlight
                        text={
                          r.items.find(([s]) =>
                            terms.some((t) => norm(s).includes(t)),
                          )?.[0] || r.cat
                        }
                        terms={terms}
                      />
                    ) : (
                      r.cat
                    )}
                  </small>
                </span>
              </button>
              <Favorite r={r} book={book} />
            </div>
          ))}
          {prep && !recipes.some((r) => r.prep) ? (
            <EmptyPrep admin={book.admin} manage={manage} />
          ) : (
            !shown.length && (
              <div className="empty">
                <h2>
                  {fav && !favs.length
                    ? "Здесь будут избранные напитки"
                    : "Ничего не найдено"}
                </h2>
                <button
                  onClick={() => patch({ cat: "", query: "", fav: false })}
                >
                  Все рецепты
                </button>
              </div>
            )
          )}
        </div>
      </section>
      <section
        aria-label="Технологическая карта"
        className="detail"
        ref={right}
      >
        {active ? (
          <Recipe r={active} book={book} terms={terms} />
        ) : (
          <div className="empty-art">
            <Model />
          </div>
        )}
      </section>
      {modal === "recipe" && active && (
        <Modal cover title={active.name} close={() => setModal(null)}>
          <Recipe r={active} book={book} terms={terms} />
        </Modal>
      )}
      {modal === "sort" && (
        <Modal title="Порядок напитков" close={() => setModal(null)}>
          {[0, 1, -1].map((n, i) => (
            <button
              className="option"
              key={n}
              onClick={() => {
                patch({ order: n });
                setModal(null);
              }}
            >
              {labels[i]}
              {order === n && <Check />}
            </button>
          ))}
        </Modal>
      )}
    </div>
  );
}
function Book({ user, refresh, setUser }) {
  const [tab, setTab] = useState(0),
    [modal, setModal] = useState(""),
    [testing, setTesting] = useState(false);
  const [outdated, warn] = useState(false);
  useEffect(() => {
    if (location.protocol === "file:") return;
    let cancelled = false,
      busy = false;
    async function sync() {
      if (document.hidden || busy || cancelled) return;
      busy = true;
      try {
        const result = testing
          ? await api("session")
          : await api("sync", {
              version: user.version,
              favorites: user.favorites,
            });
        if (cancelled) return;
        warn(false);
        if (result.recipes || result.favorites)
          setUser((previous) =>
            previous?.state === "ok" ? { ...previous, ...result } : previous,
          );
      } catch {
        if (!cancelled) warn(true);
      } finally {
        busy = false;
      }
    }
    const timer = setInterval(sync, 15000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [testing, user.version, user.favorites, setUser]);
  const [filter, setFilter] = useState({
    query: "",
    cat: "",
    order: 0,
    fav: false,
  });
  const {
    favs,
    toggleFavorite,
    error: libraryError,
  } = useLibrary(user, setUser);
  const [pfFilter, setPfFilter] = useState({
    query: "",
    cat: "",
    order: 0,
    fav: false,
  });
  const [editing, enter] = useState(null);
  const illustrated = React.useMemo(
    () => withPhotos(user.recipes),
    [user.recipes],
  );
  const book = {
    ...user,
    recipes: illustrated,
    cats: [...new Set(user.recipes.map((r) => r.cat))],
    favs,
    toggleFavorite,
    edit: (r) => {
      enter(r);
      setModal("admin");
    },
  };
  return (
    <div className="shell">
      <header>
        <div className="bar">
          <Logo />
          <nav>
            {tabs.map(([title, I], i) => (
              <button
                key={i}
                disabled={testing}
                aria-current={tab === i ? "page" : undefined}
                onClick={() => {
                  setTab(i);
                  haptic();
                }}
              >
                <I />
                {title}
              </button>
            ))}
          </nav>
          <div className="user">
            <ThemeButton />
            {user.admin && (
              <Icon
                label="Управление доступом"
                disabled={testing}
                onClick={() => {
                  enter(null);
                  setModal("admin");
                }}
              >
                <ShieldCheck />
              </Icon>
            )}
            <button
              className="avatar"
              aria-label="Профиль"
              disabled={testing}
              onClick={() => setModal("profile")}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </button>
          </div>
        </div>
      </header>
      {libraryError && !testing && (
        <div className="offline" role="status">
          {libraryError}
        </div>
      )}
      {outdated && !testing && (
        <div className="offline" role="status">
          Нет связи с таблицей. Показана последняя загруженная версия.
        </div>
      )}
      <main className="page" key={tab}>
        {tab === 0 ? (
          <Catalog
            book={book}
            prep={false}
            filter={filter}
            setFilter={setFilter}
          />
        ) : tab === 4 ? (
          <Catalog
            book={book}
            prep
            filter={pfFilter}
            setFilter={setPfFilter}
            manage={() => book.edit({ prep: true })}
          />
        ) : tab === 1 ? (
          <Study book={book} />
        ) : tab === 2 ? (
          <Quiz book={book} lock={setTesting} />
        ) : (
          <Results />
        )}
      </main>
      {modal === "profile" && (
        <Modal title="Профиль" close={() => setModal("")}>
          <h3>{user.name}</h3>
          <p>{user.admin ? "Администратор" : "Бармен"}</p>
          <button className="option" onClick={refresh}>
            Обновить книгу
            <ChevronRight />
          </button>
        </Modal>
      )}
      {modal === "admin" && (
        <Modal title="Администрирование" close={() => setModal("")} wide>
          <Admin
            editing={editing}
            changed={({ recipes, version }) =>
              setUser((prev) =>
                prev?.state === "ok" ? { ...prev, recipes, version } : prev,
              )
            }
          />
        </Modal>
      )}
    </div>
  );
}
export default function App() {
  const [session, set] = useState(null),
    [error, setError] = useState("");
  async function boot() {
    set(null);
    setError("");
    if (!initData && !import.meta.env.DEV) return set({ state: "external" });
    try {
      set(await api("open"));
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    boot();
    const locked = (e) => {
      if (e.detail === 401) set({ state: "external" });
      else boot();
    };
    window.addEventListener("locked", locked);
    return () => window.removeEventListener("locked", locked);
  }, []);
  return session?.state === "ok" ? (
    <Book user={session} refresh={boot} setUser={set} />
  ) : (
    <Gate session={session} setSession={set} reload={boot} error={error} />
  );
}

function AccessRequest({ session, setSession }) {
  const [busy, setBusy] = useState(false),
    [issue, setIssue] = useState("");
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setIssue("");
    try {
      setSession(
        await api("request", { name: e.target.elements.person.value }),
      );
    } catch (e) {
      setIssue(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <h1>
        {{
          denied: "Заявка отклонена",
          retry: "Повторная заявка",
        }[session.state] || "Доступ к рецептам"}
      </h1>
      <label>
        Имя и фамилия
        <input
          name="person"
          defaultValue={session.name}
          autoComplete="name"
          minLength={2}
          maxLength={64}
          required
        />
      </label>
      <button className="primary" disabled={busy}>
        {busy
          ? "Отправляем…"
          : session.state === "new"
            ? "Запросить доступ"
            : "Запросить снова"}
      </button>
      <Notice error={issue} />
    </form>
  );
}

function AccessStatus({ session, reload, retry }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(
      () => setReady(true),
      Math.max(0, (session.retryAt || 0) * 1000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session.retryAt]);
  const { state } = session;
  if (state === "kicked")
    return (
      <section className="access-status" role="status">
        <h1>Сессия завершена</h1>
        <p>
          Доступ к книге сохранён. Закройте это окно и откройте книгу заново в
          Telegram.
        </p>
        {window.Telegram?.WebApp && (
          <button
            className="primary"
            onClick={() => window.Telegram.WebApp.close()}
          >
            Закрыть
          </button>
        )}
      </section>
    );
  return (
    <section className="access-status" role="status">
      <h1>
        {state === "waiting" ? "Заявка отправлена" : "Доступ заблокирован"}
      </h1>
      <p>
        {session.notice ||
          (state === "waiting"
            ? "После одобрения вы сможете открыть книгу с любого устройства под этим аккаунтом Telegram."
            : "Обратитесь к администратору бара.")}
      </p>
      <button className="primary" onClick={reload}>
        Проверить доступ
      </button>
      {state === "waiting" && ready && (
        <button className="plain" onClick={retry}>
          Запросить снова
        </button>
      )}
    </section>
  );
}
