"""Private chat search. Do not use untrusted sheet values as Telegram markup."""
import re
import unicodedata


def normalize(text):
    value = unicodedata.normalize("NFKC", text).casefold().replace("ё", "е")
    return " ".join(re.findall(r"[^\W_]+", value))


def find_drinks(menu, query):
    term = normalize(query)
    if not term:
        return []
    tokens = term.split()
    matches = []
    for item in menu:
        label = normalize(item["name"])
        if all(token in label for token in tokens):
            rank = 0 if term == label else 1 if label.startswith(term) else 2
            matches.append((rank, label, item))
    matches.sort(key=lambda m: m[:2])
    if sum(rank == 0 for rank, _, _ in matches) == 1:
        return [matches[0][2]]
    return [item for _, _, item in matches]


def chat_response(menu, query="", rid=None):
    if rid is not None:
        matches = [item for item in menu if item["id"] == rid]
    else:
        matches = find_drinks(menu, query)
    if not matches:
        return "Ничего не нашёл. Пришлите название напитка или его часть.", [], None
    if len(matches) == 1:
        item = matches[0]
        lines = [item["name"], item["cat"], "", "Состав на 1 порцию"]
        lines += [f"• {n} — {q}" if q else f"• {n}" for n, q in item["items"]]
        for field, label in (("method","Метод"), ("glass","Посуда"), ("garnish","Гарнир"), ("note","Примечание")):
            if item[field]:
                lines += ["", label, item[field]]
        text = "\n".join(lines)
        if len(text.encode("utf-16-le")) > 8000:
            text = "Рецепт не помещается в сообщение. Откройте его в книге."
        return text, [], item["id"]
    keyboard = [[{"text": f"{item['name']} · {item['cat']}"[:64],
                  "callback_data": "drink:" + item["id"]}] for item in matches[:8]]
    prompt = "Выберите напиток" if len(matches) <= 8 else f"Нашёл {len(matches)}. Показываю первые 8. Можно уточнить название."
    return prompt, keyboard, None
