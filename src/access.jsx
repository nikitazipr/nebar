import { useState } from "react";
import { Ban, UserPlus, LogOut, Undo2 } from "lucide-react";
import { Modal, Icon, Notice } from "./ui";

const labels = {
  waiting: "Ждёт решения",
  denied: "Отклонено",
  kicked: "Сессия завершена",
  invited: "До первого входа",
  ok: "Доступ открыт",
  banned: "Заблокирован",
};

const changes = {
  denied: [
    "Отклонить заявку?",
    "Можно будет подать новую заявку.",
    "Отклонить",
  ],
  kick: [
    "Завершить сессию?",
    "Доступ с этого устройства закроется. Для следующего входа нужна новая заявка.",
    "Завершить сессию",
  ],
  cancel: [
    "Отменить приглашение?",
    "Для входа понадобится заявка.",
    "Отменить приглашение",
  ],
  ban: [
    "Заблокировать пользователя?",
    "Книга и поиск в боте станут недоступны на всех устройствах. Новые заявки будут заблокированы.",
    "Заблокировать",
  ],
  unban: [
    "Снять блокировку?",
    "Пользователь сможет снова запросить доступ. Старые сессии останутся закрыты.",
    "Разблокировать",
  ],
};

function ManualAccess({ close, load, busy, issue }) {
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (await load("add", Object.fromEntries(fields))) close();
  }
  return (
    <Modal title="Добавить бармена" close={close}>
      <form className="member-form" onSubmit={submit}>
        <label>
          Имя и фамилия
          <input
            required
            name="name"
            minLength={2}
            maxLength={64}
            autoComplete="off"
          />
        </label>
        <label>
          Telegram ID
          <input
            required
            name="telegramId"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,15}"
            maxLength={16}
            autoComplete="off"
            aria-describedby="id-help"
          />
        </label>
        <small id="id-help">
          Команда /id в боте покажет номер. Доступ получит первое устройство, с
          которого этот аккаунт откроет книгу.
        </small>
        <Notice error={issue} />
        <button className="primary" disabled={busy}>
          Разрешить вход
        </button>
      </form>
    </Modal>
  );
}

export function Members({ members, load, busy, issue, clear }) {
  const [dialog, show] = useState(null);
  function open(kind, member) {
    clear("");
    show({ kind, member });
  }
  function close() {
    clear("");
    show(null);
  }
  async function confirm() {
    const state = dialog.kind === "cancel" ? "kick" : dialog.kind;
    if (await load("decide", { id: dialog.member.id, state })) close();
  }
  const action = changes[dialog?.kind];
  return (
    <>
      <div className="line members-heading">
        <h3>Пользователи</h3>
        <button
          className="add-member"
          disabled={busy}
          onClick={() => open("add")}
        >
          <UserPlus />
          Добавить
        </button>
      </div>
      {!dialog && <Notice error={issue} />}
      {!members.length && <p>Заявок пока нет</p>}
      {members.map((m) => (
        <section className="result member" key={m.id}>
          <div className="line">
            <strong>{m.name}</strong>
            <small>{labels[m.state]}</small>
          </div>
          <div className="member-id">
            <span>
              {m.username
                ? "@" + m.username
                : m.state === "invited"
                  ? "Ожидает входа"
                  : "Без юзернейма"}
            </span>
            <span>ID {m.uid}</span>
          </div>
          <small>
            {new Date(m.created * 1000).toLocaleString("ru", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </small>
          <div className="member-actions">
            {m.state === "banned" ? (
              <button onClick={() => open("unban", m)} disabled={busy}>
                <Undo2 />
                Разблокировать
              </button>
            ) : (
              <>
                {m.state === "waiting" && (
                  <button disabled={busy} onClick={() => open("denied", m)}>
                    Отклонить
                  </button>
                )}
                {["waiting", "denied", "kicked"].includes(m.state) && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => load("decide", { id: m.id, state: "ok" })}
                  >
                    Одобрить
                  </button>
                )}
                {m.state === "ok" && (
                  <button disabled={busy} onClick={() => open("kick", m)}>
                    <LogOut />
                    Завершить сессию
                  </button>
                )}
                {m.state === "invited" && (
                  <button disabled={busy} onClick={() => open("cancel", m)}>
                    Отменить приглашение
                  </button>
                )}
                <Icon
                  label={"Заблокировать · " + m.name}
                  disabled={busy}
                  onClick={() => open("ban", m)}
                >
                  <Ban />
                </Icon>
              </>
            )}
          </div>
        </section>
      ))}
      {dialog?.kind === "add" && (
        <ManualAccess {...{ close, load, busy, issue }} />
      )}
      {action && (
        <Modal title={action[0]} close={close}>
          <div className="member-confirm">
            <strong>
              {dialog.member.name} · ID {dialog.member.uid}
            </strong>
            <p>{action[1]}</p>
            <Notice error={issue} />
            <button className="primary" disabled={busy} onClick={confirm}>
              {action[2]}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
