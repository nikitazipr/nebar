import { useEffect, useRef, useState } from "react";
import { api, storage, save } from "./api";

export function useLibrary(user, setUser) {
  const queue = useRef(Promise.resolve());
  const edits = useRef(0);
  const [error, warn] = useState("");
  const key = "ng.favs." + user.uid;
  const favs = user.favorites || [];

  function update(ids) {
    setUser((prev) =>
      prev?.state === "ok" && prev.uid === user.uid
        ? { ...prev, favorites: ids }
        : prev,
    );
  }
  function mutate(action, data) {
    const seq = ++edits.current;
    queue.current = queue.current.then(async () => {
      try {
        const result = await api(action, data, true);
        if (action === "importFavorites") save(key, []);
        if (seq === edits.current) update(result.favorites);
        warn("");
      } catch (e) {
        warn("Не удалось обновить избранное. Проверьте соединение.");
        if (seq === edits.current) {
          try {
            const result = await api("sync", {
              version: user.version,
              favorites: null,
            });
            if (seq === edits.current && result.favorites)
              update(result.favorites);
          } catch {}
        }
      }
    });
  }
  useEffect(() => {
    const old = storage(key, []);
    if (location.protocol !== "file:" && Array.isArray(old) && old.length) {
      update([...new Set([...favs, ...old])]);
      mutate("importFavorites", { ids: old });
    }
  }, [key]);

  function toggleFavorite(id) {
    const saved = !favs.includes(id);
    update(saved ? [id, ...favs] : favs.filter((x) => x !== id));
    mutate("favorite", { id, saved });
  }
  return { favs, toggleFavorite, error };
}
