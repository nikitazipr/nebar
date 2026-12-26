// Illustration variants. These are not preparation instructions.
export function look(r) {
  const n = (r?.name || "").toLowerCase(),
    tea = r?.cat.includes("Чаи") && !/cold/.test(n);
  const glass =
    tea || /глинт|пиво/.test(n)
      ? "cup"
      : /маргарит|margarita|bon bon|sour|ohana|susano/.test(n)
        ? "coupe"
        : /spritz|fiero|ginerol|golden/.test(n)
          ? "wine"
          : /negroni|black|сет|stag/.test(n)
            ? "rocks"
            : "tall";
  const tone =
    /малина|малин|ягод|клубник|гранат|ohana|bon bon|ежевич|diablo/.test(n)
      ? "berry"
      : /глинт|negroni|black|пуэр/.test(n)
        ? "red"
        : /мят|mojito|киви|щавель|алое|алоэ|clover|яблок/.test(n)
          ? "green"
          : /анчан|лаванд|susano/.test(n)
            ? "violet"
            : /island|cola|whiskey|пиво|ассам/.test(n)
              ? "cola"
              : /tonic|margarita|чай зелен|жасмин|вода/.test(n)
                ? "lime"
                : "gold";
  const available = {
    tall: ["cola", "lime", "green", "berry", "gold"],
    cup: ["red", "cola", "gold", "lime", "green", "berry", "violet"],
    coupe: ["berry", "violet", "lime", "cola"],
    wine: ["lime", "gold"],
    rocks: ["red", "gold"],
  };
  return {
    glass,
    tone: available[glass].includes(tone) ? tone : available[glass][0],
  };
}
export const colors = {
  berry: ["#ff5476", "#a00036"],
  gold: ["#ffca45", "#e34103"],
  green: ["#ccea37", "#388009"],
  red: ["#d53918", "#570019"],
  violet: ["#c996f5", "#5d2497"],
  cola: ["#ffab34", "#651302"],
  lime: ["#faf693", "#d2b848"],
};
