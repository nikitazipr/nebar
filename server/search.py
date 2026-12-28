"""Private chat search. Do not use untrusted sheet values as Telegram markup."""
import re
import unicodedata


def normalize(text):
    value = unicodedata.normalize("NFKC", text).casefold().replace("ё", "е")
    return " ".join(re.findall(r"[^\W_]+", value))


LATIN = dict(zip("абвгдежзийклмнопрстуфхцчшщъыьэюя",
                 "a b v g d e zh z i y k l m n o p r s t u f h ts ch sh sch _ y _ e yu ya".replace("_", "").split(" ")))
LAYOUT = str.maketrans("qwertyuiopasdfghjklzxcvbnm", "йцукенгшщзфывапролдячсмить")
TYPES = {
    "ром rum": "",
    "джин gin": "bickens бикенс hopers хоперс beefeater бифитер tanqueray бомбей bombay hendricks gordons",
    "текила tequila": "olmeca ольмека sauza эсполон espolon patron",
    "водка vodka": "столичная stolichnaya absolut абсолют smirnoff белуга beluga finlandia",
    "виски whiskey whisky скотч": "jameson джемесон ballantines chivas grants dewars бурбон bourbon",
    "бурбон bourbon": "",
    "ликер liqueur": "bols болс baileys бейлис cointreau куантро malibu малибу kahlua калуа amaretto амаретто curaçao кюрасао",
    "биттер bitter": "campari кампари aperol апероль angostura ангостура",
    "вермут vermouth": "martini мартини cinzano чинзано",
    "игристое вино sparkling": "prosecco просекко шампанское cava",
    "вино wine": "merlot мерло каберне cabernet шардоне chardonnay совиньон sauvignon",
    "коньяк cognac": "hennessy хеннесси courvoisier",
    "сироп syrup": "monin монин routin 1883",
}
# Phrase groups are expanded only for ingredients that match the whole phrase.
GROUPS = [
    "bacardi|бакарди|bakardi", "blanca|бланка", "olmeca|ольмека|олмека",
    "bickens|бикенс", "hopers|хоперс", "bols|болс", "triple sec|трипл сек|трипл секонд",
    "long island|лонг айленд|лонг айланд|лонг исланд|лонг|liit|лиит",
    "mojito|мохито", "margarita|маргарита", "mai tai|май тай", "martini|мартини",
    "negroni|негрони", "spritz|шприц|спритц", "aperol|апероль", "fiero|фиеро",
    "daiquiri|дайкири", "pina colada|пина колада", "sour|сауэр|сауер|соуэр",
    "ice tea|iced tea|айс ти|холодный чай", "cold brew|колд брю|колдбрю",
    "gin tonic|джин тоник|джт|gt", "lime|лайм", "lemon|лимон", "orange|апельсин",
    "mint|мята", "cola|кола", "tonic|тоник", "red bull|ред булл|редбулл|энергетик",
    "cranberry|клюква", "strawberry|клубника", "raspberry|малина", "fruit|фрукты",
    "tea|чай|чаи", "coffee|кофе", "juice|сок", "пф|п ф|полуфабрикат|заготовка",
    "безалкогольный|безалкогольные|б а|ба|mocktail", "shake|шейк", "build|билд", "stir|стир",
]
GROUPS += ["|".join(k.split()) for k in TYPES]
PHRASES = [
    ("ром rum", "bacardi|бакарди|bakardi|brugal|бругал|havana club|captain morgan|капитан морган|angostura rum|plantation|barcelo|барсело|kraken"),
    ("текила tequila", "jose cuervo"), ("виски whiskey whisky", "jack daniels|джек дэниэлс|red label|black label|jim beam"),
    ("бурбон bourbon", "jim beam|джим бим|makers mark"), ("ликер liqueur", "triple sec|трипл сек"),
    ("коньяк cognac", "remy martin")
]


def latin(s):
    return "".join(LATIN.get(c, c) for c in s)


def index(r):
    name = normalize(r["name"])
    tokens = [name, r["cat"], r["method"], r["glass"], r["garnish"], r["note"], r.get("tags","")]
    if r.get("prep"):
        tokens.append("пф")
    ingredients = normalize(" ".join(n for n, _ in r["items"]))
    tokens.append(ingredients)
    combined = " " + normalize(" ".join(tokens)) + " "
    aliases = []
    for group in GROUPS:
        variants = group.split("|")
        if any(" "+v+" " in combined for v in variants):
            aliases.extend(variants)
    for kind, brands in TYPES.items():
        if any(" "+v+" " in combined for v in brands.split()):
            aliases.append(kind)
    for kind, phrases in PHRASES:
        if any(" "+v+" " in combined for v in phrases.split("|")):
            aliases.append(kind)
    for term in [name] + [v for v in aliases if v not in TYPES]:
        parts = [w for w in term.split() if w not in ("new","и","and")]
        if len(parts)>1:
            tokens.extend(["".join(p[0] for p in parts), "".join(parts)])
    source = normalize(" ".join(tokens+aliases))
    return list(dict.fromkeys((source+" "+latin(source)).split()))


def query_forms(query):
    key = normalize(query)
    wrong = key.translate(LAYOUT)
    return [key.split(), latin(key).split(), wrong.split()]


def exact(r, query):
    return normalize(r["name"]) == normalize(query)


def find_drinks(menu, query):
    term = normalize(query)
    if not term:
        return []
    forms = query_forms(term)
    matches = []
    for item in menu:
        label = normalize(item["name"])
        tokens = item.get("keywords") or index(item)
        if any(all((part in tokens if part in ("ром","rom","rum") else
                    any(w.startswith(part) for w in tokens)) for part in form) for form in forms if form):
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
        amount = f'Выход {item["yieldMl"]} мл' if item.get("yieldMl") else "Состав на 1 порцию"
        lines = [item["name"], item["cat"], "", amount]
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
