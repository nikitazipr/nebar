import React, { useState, useEffect } from "react";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Pencil,
  Copy,
  Image as Picture,
  RotateCcw,
} from "lucide-react";
import { Icon, Notice, Modal } from "./ui";
import { api } from "./api";
import { searchFor } from "./search";

function draft(r = {}) {
  return {
    name: "",
    cat: r.prep ? "ПФ" : "",
    tags: "",
    photo: "",
    glass: "",
    method: "",
    garnish: "",
    note: "",
    yieldMl: "",
    orbit: "",
    prep: false,
    ...r,
    items: (r.items || [["", ""]]).map((pair) => [...pair]),
  };
}
export function Editor({ editing, changed }) {
  const [state, update] = useState(null),
    [r, set] = useState(null),
    [query, search] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [confirm, ask] = useState(null),
    [preview, view] = useState(null),
    [toast, say] = useState("");
  useEffect(() => {
    let gone = false;
    api("catalog")
      .then((data) => {
        if (gone) return;
        update(data);
        if (editing?.id) {
          const current = data.recipes.find((x) => x.id === editing.id);
          if (current) set(draft(current));
          else fail("Позиция уже удалена.");
        } else if (editing) set(draft(editing));
      })
      .catch((e) => {
        if (!gone) fail(e.message);
      });
    return () => {
      gone = true;
    };
  }, []);
  async function commit(operation, id, recipe) {
    wait(true);
    fail("");
    say("");
    ask(null);
    try {
      const data = await api("editRecipe", {
        operation,
        id,
        recipe,
        version: state.editVersion,
      });
      update(data);
      changed(data);
      set(null);
      search("");
      say(
        {
          save: "Рецепт сохранён",
          remove: "Позиция в корзине",
          restore: "Позиция восстановлена",
          reset: "Возвращена версия из таблицы",
        }[operation],
      );
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  async function card(item) {
    wait(true);
    fail("");
    try {
      const data = await api("card", { id: item.id });
      view({ name: item.name, image: data.image });
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const patch = (key, value) => set({ ...r, [key]: value });
  const change = (i, n, v) => {
    const items = r.items.map((pair) => [...pair]);
    items[i][n] = v;
    patch("items", items);
  };
  const shift = (i, j) => {
    const items = [...r.items];
    [items[i], items[j]] = [items[j], items[i]];
    patch("items", items);
  };
  const list = state?.recipes.filter(searchFor(query)) || [];
  const categories = [
    ...new Set([...(state?.recipes || []).map((x) => x.cat), "ПФ"]),
  ];
  const field = (key, label, maxLength, extra = {}) => (
    <label key={key}>
      {label}
      <input
        {...extra}
        value={r[key] ?? ""}
        maxLength={maxLength}
        onChange={(e) => patch(key, e.target.value)}
      />
    </label>
  );
  function begin(value) {
    set(value);
    say("");
    fail("");
  }
  return (
    <section className="editor">
      {state && !r && (
        <>
          <div className="line">
            <h3>Рецепты · {state.recipes.length}</h3>
            <button className="primary" onClick={() => begin(draft())}>
              <Plus />
              Добавить
            </button>
          </div>
          <input
            type="search"
            placeholder="Название, тег или категория"
            aria-label="Поиск в редакторе"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {toast && <p role="status">{toast}</p>}
          {state.trash.length > 0 && (
            <details>
              <summary>Корзина · {state.trash.length}</summary>
              {state.trash.map((t) => (
                <div className="edit-row" key={t.id}>
                  <span>{t.name}</span>
                  <button
                    disabled={busy}
                    onClick={() => commit("restore", t.id)}
                  >
                    Вернуть
                  </button>
                </div>
              ))}
            </details>
          )}
          {!list.length && <p>Нет совпадений</p>}
          <div>
            {list.map((item) => (
              <div className="edit-row" key={item.id}>
                <button
                  className="edit-name"
                  onClick={() => begin(draft(item))}
                >
                  <b>{item.name}</b>
                  <small>
                    {item.cat} ·{" "}
                    {item.origin === "custom"
                      ? "В приложении"
                      : item.origin === "edited"
                        ? "Есть правки"
                        : "Google"}
                  </small>
                </button>
                <Icon
                  label={"Карточка · " + item.name}
                  disabled={busy}
                  onClick={() => card(item)}
                >
                  <Picture />
                </Icon>
                <Icon
                  label={"Изменить · " + item.name}
                  disabled={busy}
                  onClick={() => begin(draft(item))}
                >
                  <Pencil />
                </Icon>
              </div>
            ))}
          </div>
        </>
      )}
      {r && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commit("save", r.id, r);
          }}
        >
          <div className="line">
            <h3>{r.id ? "Редактирование" : "Новая позиция"}</h3>
            <button type="button" disabled={busy} onClick={() => begin(null)}>
              К списку
            </button>
          </div>
          <small>
            Изменения действуют в книге и боте. Исходная таблица сохраняется.
          </small>
          {field("name", "Название", 120, { required: true })}
          {field("cat", "Категория", 80, {
            required: true,
            list: "categories",
            placeholder: "Введите или выберите",
          })}
          <datalist id="categories">
            {categories.map((c) => (
              <option value={c} key={c} />
            ))}
          </datalist>
          <label className="check">
            <input
              type="checkbox"
              checked={r.prep}
              onChange={(e) =>
                set({
                  ...r,
                  prep: e.target.checked,
                  cat:
                    e.target.checked && !r.cat
                      ? "ПФ"
                      : !e.target.checked && r.cat === "ПФ"
                        ? ""
                        : r.cat,
                })
              }
            />
            Полуфабрикат
          </label>
          {field("tags", "Теги, синонимы и сокращения", 350, {
            placeholder: "Через запятую",
          })}
          {field("yieldMl", "Выход, мл", 12, { inputMode: "decimal" })}
          <h3>Состав</h3>
          {r.items.map(([name, dose], i) => (
            <div key={i} className="edit-item">
              <input
                required
                aria-label={"Ингредиент " + (i + 1)}
                placeholder="Ингредиент"
                maxLength={140}
                value={name}
                onChange={(e) => change(i, 0, e.target.value)}
              />
              <input
                aria-label={"Количество " + (i + 1)}
                placeholder="100 г или 50 мл"
                maxLength={140}
                value={dose}
                onChange={(e) => change(i, 1, e.target.value)}
              />
              <div className="edit-order">
                <Icon
                  type="button"
                  disabled={!i}
                  label={"Выше " + (i + 1)}
                  onClick={() => shift(i, i - 1)}
                >
                  <ArrowUp />
                </Icon>
                <Icon
                  type="button"
                  disabled={i === r.items.length - 1}
                  label={"Ниже " + (i + 1)}
                  onClick={() => shift(i, i + 1)}
                >
                  <ArrowDown />
                </Icon>
                <Icon
                  type="button"
                  disabled={r.items.length < 2}
                  label={"Удалить ингредиент " + (i + 1)}
                  onClick={() =>
                    patch(
                      "items",
                      r.items.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 />
                </Icon>
              </div>
            </div>
          ))}
          <button
            type="button"
            disabled={r.items.length >= 50}
            onClick={() => patch("items", [...r.items, ["", ""]])}
          >
            <Plus />
            Ингредиент
          </button>
          {field("method", "Метод", 450)}
          {field("glass", "Посуда", 120)}
          {field("garnish", "Гарнир", 220)}
          <label>
            Примечание
            <textarea
              rows={3}
              maxLength={800}
              value={r.note}
              onChange={(e) => patch("note", e.target.value)}
            />
          </label>
          {r.photo?.startsWith("embedded:") ? (
            <div className="line">
              <span>Фото из таблицы</span>
              <button type="button" onClick={() => patch("photo", "")}>
                Заменить
              </button>
            </div>
          ) : (
            field("photo", "Фото · HTTPS или Google Drive", 2048, {
              type: "url",
            })
          )}
          {field("orbit", "Обзор 360° · ссылка на MP4", 2048, {
            placeholder: "https://… или highball",
          })}
          <Notice error={error} />
          <button className="primary" disabled={busy}>
            {busy ? "Сохраняем…" : "Сохранить"}
          </button>
          {r.id && (
            <>
              <button
                type="button"
                onClick={() =>
                  begin({
                    ...r,
                    id: undefined,
                    photo: r.photo?.startsWith("embedded:") ? "" : r.photo,
                    name: r.name + " · копия",
                  })
                }
              >
                <Copy />
                Создать копию
              </button>
              {r.origin === "edited" && (
                <button type="button" onClick={() => ask("reset")}>
                  <RotateCcw />
                  Вернуть данные Google
                </button>
              )}
              <button
                type="button"
                className="danger"
                onClick={() => ask("remove")}
              >
                <Trash2 />
                Удалить позицию
              </button>
            </>
          )}
        </form>
      )}
      {!r && <Notice error={error} />}
      {!state && !error && <p>Загружаем каталог…</p>}
      {confirm && (
        <Modal
          title={
            confirm === "remove" ? "Перенести в корзину?" : "Отменить правки?"
          }
          close={() => ask(null)}
        >
          <p>{r.name}</p>
          <p>
            {confirm === "remove"
              ? "Рецепт исчезнет из книги и бота. Его можно восстановить в корзине."
              : "Книга снова покажет данные из таблицы."}
          </p>
          <button className="primary" onClick={() => commit(confirm, r.id)}>
            Подтвердить
          </button>
          <button className="plain" onClick={() => ask(null)}>
            Отмена
          </button>
        </Modal>
      )}
      {preview && (
        <Modal title="Карточка для Telegram" close={() => view(null)}>
          <img className="card-print" alt={preview.name} src={preview.image} />
          <a download="ne-gorchit.jpg" className="primary" href={preview.image}>
            Скачать JPEG
          </a>
        </Modal>
      )}
    </section>
  );
}
