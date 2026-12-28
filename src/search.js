const map = (from, to) =>
  Object.fromEntries([...from].map((x, i) => [x, to[i]]));
const keyboard = map(
  "qwertyuiopasdfghjklzxcvbnm",
  "йцукенгшщзфывапролдячсмить",
);
const latin = map(
  "абвгдежзийклмнопрстуфхцчшщъыьэюя",
  "a b v g d e zh z i y k l m n o p r s t u f h ts ch sh sch  y  e yu ya".split(
    " ",
  ),
);
const clean = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("ё", "е")
    .match(/[\p{L}\p{N}]+/gu) || [];
const swap = (s, table) => [...s].map((c) => table[c] ?? c).join("");
export function searchFor(query) {
  const words = clean(query);
  if (!words.length) return () => true;
  const forms = [
    words,
    ...[keyboard, latin].map((table) =>
      words.map((w) => swap(w, table)).filter(Boolean),
    ),
  ];
  return (r) => {
    const tokens =
      r.keywords ||
      clean(
        [
          r.name,
          r.cat,
          ...r.items.flat(),
          r.method,
          r.glass,
          r.garnish,
          r.tags,
        ].join(" "),
      );
    return forms.some(
      (parts) =>
        parts.length > 0 &&
        parts.every((part) =>
          ["ром", "rom", "rum"].includes(part)
            ? tokens.includes(part)
            : tokens.some((w) => w.startsWith(part)),
        ),
    );
  };
}
