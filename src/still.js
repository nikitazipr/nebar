// Only the visual cues leave the recipe. No ingredient names or user-provided
// markup are inserted into the SVG.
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

// Rim Y, inner half-width, floor Y, right wall down to its flat base.
// The left wall is a reflection. Garnishes and the liquid follow these anchors.
const profiles = {
  tall: [49, 39, 210, "L34 204 Q33 210 28 210", 28],
  gibraltar: [48, 46, 210, "L41 126 L32 204 Q31 210 25 210", 25],
  rocks: [86, 60, 206, "L53 198 Q52 206 44 206", 44],
  shot: [93, 39, 203, "L29 198 Q28 203 22 203", 22],
  cup: [82, 59, 201, "L55 155 Q53 195 33 201", 33],
  irish: [58, 49, 178, "L44 132 Q41 169 13 178", 13],
  wine: [42, 53, 151, "C68 107 63 142 7 151", 7],
  flute: [38, 28, 153, "Q28 142 5 153", 5],
  coupe: [70, 78, 133, "C76 108 54 127 8 133", 8],
  martini: [62, 79, 143, "L7 143", 7],
  jar: [54, 40, 207, "L40 72 Q55 80 55 90 L55 196 Q55 207 45 207", 45],
};
const fruitColors = {
  lemon: ["#ffe553", "#f8c624"],
  lime: ["#c8ed59", "#579729"],
  orange: ["#ff9c22", "#ed6314"],
  grapefruit: ["#ff7168", "#ffbe37"],
};
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
function wheel(fruit, decor, w, y) {
  const [pulp, peel] = fruitColors[fruit];
  // Put the cut at the lip, with the lower half hidden behind the glass.
  if (/цедр|твист/.test(decor))
    return (
      '<path d="M' +
      (w - 20) +
      " " +
      (y + 4) +
      'q42 -30 34 -4t-13 28q-20 8 -9 -9" fill="none" stroke="' +
      peel +
      '" stroke-width="6" stroke-linecap="round"/>'
    );
  const wedge = /дольк|половин/.test(decor);
  return (
    '<g transform="translate(' +
    (w - 6) +
    " " +
    (y - 3) +
    ') rotate(20) scale(.86 1)">' +
    '<path d="M-27 0A27 27 0 1 1 27 0' +
    (wedge ? "Z" : "A27 27 0 1 1 -27 0Z") +
    '" fill="#fff5c1" stroke="' +
    peel +
    '" stroke-width="4"/>' +
    repeat(
      wedge ? 5 : 10,
      (i) =>
        '<g transform="rotate(' +
        i * (wedge ? -36 : 36) +
        ')"><path d="M3 -2L18 -13Q24 -8 22 -1L3 0Z" fill="' +
        pulp +
        '"/><path d="M8 -4L19 -8M12 -3L20 -4" stroke="#fff" opacity=".45" stroke-linecap="round"/></g>',
    ) +
    "</g>"
  );
}

function iceCubes(style, w, fill, bottom) {
  if (style === "none") return "";
  const h = bottom - fill,
    single = style === "sphere" || style === "block";
  const size = Math.min(
    w * (single ? 1.12 : style === "crushed" ? 0.3 : 0.65),
    h * (single ? 0.6 : 0.48),
  );
  return repeat(
    single ? 1 : style === "crushed" ? 15 : h > 100 ? 5 : 2,
    (i) => {
      const cols = style === "crushed" ? 5 : 2;
      const x = single ? 0 : ((i % cols) - (cols - 1) / 2) * size * 0.98;
      const y =
        fill +
        size * (0.32 + 0.92 * Math.floor(i / cols) + 0.12 * Math.sin(i * 17));
      return (
        '<g transform="translate(' +
        x +
        " " +
        y +
        ") rotate(" +
        (i % 2 ? 21 : -18) +
        ") scale(" +
        size / 30 +
        ')"><rect x="-15" y="-15" width="30" height="30" rx="' +
        (style === "sphere" ? 15 : 6) +
        '" fill="url(#cube)" stroke="#fff" stroke-opacity=".68"/><path d="M-10 6V-6Q-10 -10 -5 -10H6" fill="none" stroke="#fff" stroke-width="2.3" opacity=".7" stroke-linecap="round"/></g>'
      );
    },
  );
}
function art({ type, ice, fruit, decor, top, bottom, fizz }) {
  const [y, w, b, side, base] = profiles[type];
  const fill = y + Math.min(18, (b - y) * 0.19);
  let ix = 0;
  const left = side.replace(/\d+/g, (n) => (ix++ % 2 ? n : "-" + n));
  const path =
    "M" + w + " " + y + side + "H-" + base + " M-" + w + " " + y + left;
  const stem = ["wine", "coupe", "martini", "irish", "flute"].includes(type);
  const handle = ["cup", "irish"].includes(type);
  const rim = "M-" + w + " " + y + "Q0 " + (y + 15) + " " + w + " " + y;

  const mint = /мят|базил|розмар/.test(decor);
  const cinnamon = /кориц/.test(decor);
  const berry = /вишн|малин|клубник|ягод/.test(decor);
  const topY = y - (fruit || cinnamon || mint || berry ? 36 : 10);
  const h = 224 - topY,
    width = Math.max(170, 2 * (w + (fruit ? 30 : 12)), handle ? 210 : 0);
  const cx = handle ? 12 : 0;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
    (cx - width / 2) +
    " " +
    topY +
    " " +
    width +
    " " +
    h +
    '">' +
    '<defs><linearGradient id="body" x2="0" y2="1"><stop stop-color="' +
    top +
    '"/><stop offset="1" stop-color="' +
    bottom +
    '"/></linearGradient>' +
    '<linearGradient id="shine"><stop stop-color="#ffffff" stop-opacity=".52"/><stop offset=".18" stop-color="white" stop-opacity=".05"/><stop offset=".72" stop-color="#1b1414" stop-opacity=".09"/><stop offset=".88" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity=".02"/></linearGradient>' +
    '<linearGradient id="cube" x2=".6" y2="1"><stop stop-color="#fff" stop-opacity=".9"/><stop offset=".6" stop-color="#eefaff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity=".6"/></linearGradient>' +
    '<clipPath id="wall"><path d="M0 ' +
    y +
    "H" +
    w +
    side +
    "H0Z M0 " +
    y +
    "H-" +
    w +
    left +
    'H0Z"/></clipPath></defs>' +
    (stem
      ? '<path d="M-10 ' +
        (b - 4) +
        "Q-3 " +
        (b + 3) +
        " -3 " +
        (b + 12) +
        "V201Q-4 206 -34 210Q0 217 34 210Q4 206 3 201V" +
        (b + 12) +
        "Q3 " +
        (b + 3) +
        " 10 " +
        (b - 4) +
        '" fill="url(#cube)" stroke="#adaaaa"/><ellipse cy="211" rx="34" ry="4" fill="url(#shine)" stroke="#cfcfcd"/>'
      : "") +
    (handle
      ? '<path d="M' +
        (w - 2) +
        " " +
        (y + 19) +
        'c54 -21 46 54 -4 65" fill="none" stroke="#b6b8b7" stroke-width="10"/><path d="M' +
        (w - 2) +
        " " +
        (y + 17) +
        'c54 -21 46 54 -4 65" fill="none" stroke="#fff" stroke-width="3"/>'
      : "") +
    '<ellipse cy="' +
    y +
    '" rx="' +
    w +
    '" ry="7" fill="#c9dae6" fill-opacity=".19" stroke="#aaaeb4" stroke-width="2"/>' +
    (fruit ? wheel(fruit, decor, w, y) : "") +
    '<g clip-path="url(#wall)"><rect x="-90" y="' +
    y +
    '" width="180" height="182" fill="#c2d4e4" opacity=".23"/>' +
    '<rect x="-90" y="' +
    fill +
    '" width="180" height="' +
    (b - fill - (stem ? 2 : 9)) +
    '" fill="url(#body)"/>' +
    '<ellipse cy="' +
    fill +
    '" rx="' +
    w +
    '" ry="7" fill="' +
    top +
    '"/>' +
    '<ellipse cy="' +
    fill +
    '" rx="' +
    (w - 3) +
    '" ry="5" fill="#fff" opacity=".25"/>' +
    iceCubes(ice, w, fill, b) +
    (fizz
      ? repeat(
          26,
          (i) =>
            '<circle cx="' +
            w * 0.73 * Math.sin(43 * i) +
            '" cy="' +
            (fill + 9 + ((i * 31) % (b - fill - 22))) +
            '" r="' +
            (0.65 + (i % 3) * 0.45) +
            '" fill="#fff" opacity=".52"/>',
        )
      : "") +
    (type === "gibraltar"
      ? repeat(
          6,
          (i) =>
            '<path d="M' +
            (-40 + 16 * i) +
            " 125L" +
            (-30 + 12 * i) +
            ' 204" stroke="#fff" stroke-width="3" opacity=".29"/>',
        )
      : "") +
    '<rect x="-' +
    w +
    '" y="' +
    y +
    '" width="' +
    2 * w +
    '" height="185" fill="url(#shine)"/>' +
    '<path d="M' +
    (-w + 9) +
    " " +
    (y + 10) +
    "l4 " +
    (b - y) * 0.58 +
    '" fill="none" stroke="white" stroke-width="4" stroke-linecap="round" opacity=".6"/>' +
    "</g>" +
    '<path d="' +
    path +
    '" fill="none" stroke="#c7c9cd" stroke-width="2"/>' +
    '<path d="' +
    rim +
    '" fill="none" stroke="#f5f3ea" stroke-width="2"/>' +
    (type === "jar"
      ? '<rect x="-45" y="' +
        (y - 7) +
        '" width="90" height="20" rx="5" fill="#b49a5d"/><rect x="-45" y="' +
        (y - 7) +
        '" width="90" height="20" rx="5" fill="url(#shine)"/>'
      : "") +
    (cinnamon
      ? '<g transform="translate(-12 ' +
        fill +
        ') rotate(-24)"><rect x="-4" y="-44" width="8" height="46" rx="3" fill="#8a3a17"/><path d="M-2 -42V0" stroke="#d18748" stroke-width="2"/></g>'
      : "") +
    (mint
      ? '<g transform="translate(-12 ' +
        fill +
        ')">' +
        [-57, -8, 45]
          .map(
            (a, i) =>
              '<g transform="rotate(' +
              a +
              ')"><path d="M0 0Q-20 -20 0 -39Q20 -20 0 0" fill="' +
              (i === 0 ? "#5b982b" : "#79b935") +
              '"/><path d="M0 0V-33M0 -12L7 -21M0 -18L-7 -24" stroke="#d9ee92" fill="none"/></g>',
          )
          .join("") +
        "</g>"
      : "") +
    (berry
      ? '<g transform="translate(0 ' +
        fill +
        ')"><path d="M2 -3Q7 -26 22 -37" stroke="#688a32" stroke-width="2" fill="none"/><circle cy="-5" r="10" fill="#b91b3e"/><circle cx="-4" cy="-9" r="3" fill="#ffc6bc"/></g>'
      : "") +
    "</svg>"
  );
}

const sources = new WeakMap();
export function stillPath(r) {
  if (!sources.has(r))
    sources.set(
      r,
      "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(art(appearance(r))),
    );
  return sources.get(r);
}
