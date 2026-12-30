// Match only visual features. Product names and quantities stay out of image URLs.
const forms = [
  ["irish", /айриш|irish/],
  ["gibraltar", /гибрал|gibralt/],
  ["rocks", /рокс|олд.?ф|тумблер|rocks|old fashioned/],
  ["martini", /мартин|martini|треугол/],
  ["coupe", /купе|шале|coupe|маргарит/],
  ["flute", /флют|шампан|flute/],
  ["wine", /винн|вино|фужер|wine|кубок/],
  ["shot", /стопк|шот|shot/],
  ["cup", /чайник|пиал|чаш|круж|cup|mug/],
  ["tall", /хайбол|коллинз|highball|collins|стакан/],
];
const tones = [
  [/анчан|синяя матча|блю кюрасао|blue cura/, "#677af1", "#291681"],
  [/бабл.?гам|bubble.?gum|питай|драконий фрукт/, "#ffadc4", "#d33e83"],
  [/голубик|ежевик/, "#9774de", "#42224f"],
  [/лаванд|фиалк|violet/, "#c598e9", "#613798"],
  [/смородин|черник/, "#c25789", "#3b123f"],
  [/вишн|глинт|мерло|merlot/, "#c73a44", "#530e27"],
  [/каркаде|гибискус|гранат|красное вино/, "#e45549", "#660f23"],
  [/арбуз|клубник|землян/, "#ff9892", "#de3539"],
  [/малин|ягод|клюкв|брусник/, "#fc8392", "#b71644"],
  [/грейп|розов|pink/, "#ffb194", "#dc4345"],
  [
    /матча|matcha|киви|щавел|тархун|ало[эе]|зеленое яблок|базил/,
    "#cae777",
    "#42813c",
  ],
  [/мохито|mojito|огурец|огурц|зеленый чай|сенча|жасмин/, "#e5ed9b", "#839e3d"],
  [/эспрессо|шоколад|какао|кофе|coffee|пуэр/, "#ad6133", "#341711"],
  [/cola|кола|island|колд брю|cold brew/, "#c36b27", "#4c190a"],
  [
    /аперол|aperol|кампари|campari|негрони|negroni|spritz/,
    "#ff9b39",
    "#b72c13",
  ],
  [/персик|абрикос/, "#ffcf8a", "#eb7834"],
  [/облепих|мандарин|апельсинов/, "#ffba36", "#da4d0c"],
  [/манго|маракуй|ананас/, "#ffde61", "#efa116"],
  [/сливк|молок|кокосов|cream/, "#fff8df", "#d5ae87"],
  [/чай|чайный|чаи|ассам|улун|earl|whisk|виски|ром|rum/, "#efb143", "#873413"],
  [/тоник|tonic|джин|gin|сода|содовая/, "#e3f5ea", "#91c6be"],
  [/лайм|мята|мяты/, "#e8ed99", "#aabd4d"],
  [/имбир|медов|лимонный сок/, "#f8e38d", "#ca8726"],
];
const lower = (s) =>
  String(s || "")
    .toLowerCase()
    .replaceAll("ё", "е");
export function appearance(r) {
  const title = lower(r.name),
    cat = lower(r.cat),
    items = r.items || [];
  const match = (s) => forms.find(([, rx]) => rx.test(s))?.[0];
  const hot =
    /чаи|горяч/.test(cat) ||
    (/глинт|чай(?=\s|$)/.test(title) && !/айс|холод|cold/.test(title + cat));
  const type =
    match(lower(r.glass)) ||
    (r.prep
      ? "jar"
      : /глинт/.test(title)
        ? "irish"
        : hot
          ? "cup"
          : /спритц|spritz|fiero/.test(title)
            ? "wine"
            : /негрони|negroni|олд фэш|old fashioned/.test(title)
              ? "rocks"
              : /сауэ?р|sour|маргарит|margarita|дайкир|daiquiri|martini/.test(
                    title,
                  )
                ? "coupe"
                : "tall");
  const names = items.map(([n]) => lower(n)).join(" ");
  const description = lower([r.method, r.note, r.garnish].join(" "));
  const iceText = description + " " + names + " " + title + " " + cat;
  const ice = /безо? (?:льда|лед)|не добавлять лед|no ice/.test(iceText)
    ? "none"
    : /крошк|краш|дроблен|crushed/.test(iceText)
      ? "crushed"
      : /сфер|шар льда|ледяной шар/.test(iceText)
        ? "sphere"
        : /большой куб|крупный куб/.test(iceText)
          ? "block"
          : /(?:^|[\s-])(лед|льда|льдом|льду|ice|iced|айс)(?=$|[\s.,-])|кубик/.test(
                iceText,
              )
            ? "cubes"
            : "none";
  const garnish =
    lower(r.garnish).trim() ||
    items
      .filter(([n, d]) =>
        /слайс|чипс|дольк|палочк|веточк|цедра|листик|кружоч/.test(
          lower(n + " " + d),
        ),
      )
      .map(([n]) => lower(n))
      .join(" ");
  const decor =
    r.prep || /без гарнир|без украш|нет|не нужны/.test(garnish) ? "" : garnish;
  const fruit = /грейп/.test(decor)
    ? "grapefruit"
    : /лайм/.test(decor)
      ? "lime"
      : /апельсин|мандарин/.test(decor)
        ? "orange"
        : /лимон/.test(decor)
          ? "lemon"
          : "";
  const findTone = (s) => tones.find(([rx]) => rx.test(s));
  const main =
    findTone(
      title.replace(/зеленый чай/g, "жасмин").replace(/чай(?![а-я])/g, ""),
    ) ||
    findTone(names) ||
    findTone(title) ||
    findTone(cat);
  // Blend a secondary flavour into the base, excluding garnishes.
  const secondary = items
    .filter(([, d]) => !/слайс|дольк|чипс/.test(lower(d)))
    .map(([n]) => findTone(lower(n)))
    .find((t) => t && t !== main);
  function tint(index, fallback) {
    if (!main) return fallback;
    if (!secondary) return main[index];
    const rgb = [1, 3, 5].map((i) => {
      const channel = (t) => parseInt(t[index].slice(i, i + 2), 16);
      return Math.round(0.78 * channel(main) + 0.22 * channel(secondary));
    });
    return "rgb(" + rgb.join(",") + ")";
  }
  return {
    type,
    ice,
    fruit,
    decor,
    top: tint(1, "#ffe490"),
    bottom: tint(2, "#df9227"),
    fizz: /газир|тоник|tonic|просекко|prosecco|cola|кола|содовая|игрист/.test(
      names,
    ),
  };
}

// Generic studio assets, described by vessel, representative colour and visible details.
// Keep recipes out of the asset manifest. Only choose a picture after authorisation.
const inventory = `gibraltar 4c190a lemon ice
irish 660f23 cinn
gibraltar a8aaa0 orange ice
cup 8e4711
tall dc4345 lemon ice
rocks b72c13 peel orange ice
tall aabd4d mint lime ice
wine b72c13 orange ice
jar b71644
cup 873413
cup 6b2210
cup 839e3d
cup 341711
cup b71644 mint
cup c3932f lemon mint
cup 291681 lemon
cup c4936d cinn
cup cf661a mint
tall aabd4d ice
tall 9f1737 ice
tall 512642 lemon mint ice
tall 4c190a ice
tall 97c4a5 ice
tall 8f5220 mint lemon ice
tall e0a722 ice
tall 683e92 ice
tall 291681 ice
tall 42813c
tall 688834 ice
tall 488335
tall 8ca541 lemon mint ice
tall 8ca541 mint ice
tall 8ca541 lemon mint ice
tall df9227 ice
tall e24d31 grapefruit ice
tall e0a722 lemon ice
jar efa116
rocks 613d19 lime ice
gibraltar df9227 ice
rocks b72c13 ice
tall 688834
tall ac3442
tall 9f1737 ice
cup 873413
cup 873413`;
const rgb = (hex) =>
  hex.startsWith("rgb(")
    ? hex.match(/\d+/g).map(Number)
    : hex
        .replace("#", "")
        .match(/../g)
        .map((part) => parseInt(part, 16));
const fruitNames = ["lemon", "lime", "orange", "grapefruit"];
const photos = inventory
  .trim()
  .split("\n")
  .map((row, index) => {
    const [type, color, ...details] = row.trim().split(/\s+/);
    return {
      number: index + 1,
      type,
      rgb: rgb(color),
      details,
      fruit: fruitNames.find((f) => details.includes(f)) || "",
    };
  });
const similar = {
  shot: "rocks",
  martini: "coupe",
  flute: "wine",
  gibraltar: "tall",
  irish: "cup",
};
// Compare hue separately: a dark cola and a dark green tea can be close in RGB.
function colourDistance(a, b) {
  const chroma = ([r, g, b]) => [r - (g + b) / 2, (Math.sqrt(3) * (g - b)) / 2];
  const [x, y] = chroma(a),
    [u, v] = chroma(b);
  const saturation = Math.hypot(x, y) * Math.hypot(u, v);
  const huePenalty =
    (120 * (saturation - x * u - y * v)) / Math.max(7000, saturation);
  return Math.hypot(...a.map((c, i) => c - b[i])) + huePenalty;
}
function options(r) {
  const { type, ice, fruit, decor, bottom } = appearance(r);
  const color = rgb(bottom);
  const details = [];
  if (ice !== "none") details.push("ice");
  if (/мят|базил/.test(decor) || r.items?.some(([n]) => /мят/i.test(n)))
    details.push("mint");
  if (/кориц/.test(decor)) details.push("cinn");
  if (/цедр|твист/.test(decor)) details.push("peel");
  if (/чипс|сушен/.test(decor)) details.push("dry");
  const candidates = photos.filter((p) => p.type === type);
  const pool = candidates.length
    ? candidates
    : photos.filter((p) => p.type === (similar[type] || "tall"));
  return (pool.length ? pool : photos)
    .map((p) => {
      let cost = colourDistance(color, p.rgb);
      if (fruit !== p.fruit) cost += fruit ? 180 : 95;
      for (const d of details)
        if (!p.details.includes(d)) cost += d === "ice" ? 45 : 75;
      for (const d of p.details)
        if (d !== "ice" && !fruitNames.includes(d) && !details.includes(d))
          cost += 22;
      return { number: p.number, cost };
    })
    .sort((a, b) => a.cost - b.cost);
}

// Assign the most constrained matches first, sharing an image only when
// unused alternatives would show a noticeably different drink.
export function withPhotos(recipes) {
  const usage = new Map(),
    chosen = new Map();
  const matches = recipes.map((r) => ({ r, options: options(r) }));
  matches.sort(
    (a, b) =>
      Number(!!a.r.photo) - Number(!!b.r.photo) ||
      (b.options[1]?.cost - b.options[0].cost || 0) -
        (a.options[1]?.cost - a.options[0].cost || 0),
  );
  for (const { r, options } of matches) {
    const score = (p) => p.cost + Math.min(82, (usage.get(p.number) || 0) * 45);
    const photo = options.reduce((best, p) =>
      score(p) < score(best) ? p : best,
    );
    usage.set(photo.number, (usage.get(photo.number) || 0) + 1);
    chosen.set(r, photo.number);
  }
  return recipes.map((r) => ({ ...r, studio: chosen.get(r) }));
}

export function stillPath(r, thumbnail = false) {
  const number = r.studio || options(r)[0].number;
  return (
    import.meta.env.BASE_URL +
    "photos/" +
    (thumbnail ? "thumb/" : "") +
    String(number).padStart(3, "0") +
    ".webp"
  );
}
