// Preserve entered quantities. Use integer ratios so repeating results remain fractions.
function decimal(value) {
  const raw = String(value ?? "")
    .trim()
    .replace(",", ".");
  if (!/^\d{1,12}(?:\.\d{1,9})?$/.test(raw)) return null;
  const [a, b = ""] = raw.split(".");
  return [BigInt(a + b), 10n ** BigInt(b.length)];
}
function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}
function number(n, d) {
  const common = gcd(n, d);
  n /= common;
  d /= common;
  if (d === 1n) return n.toString();
  const integer = n / d;
  let remainder = n % d,
    digits = "";
  for (let i = 0; i < 12 && remainder; i++) {
    remainder *= 10n;
    digits += remainder / d;
    remainder %= d;
  }
  return remainder
    ? (integer ? integer + " " : "") + (n % d) + "/" + d
    : integer + "." + digits;
}
export function liquidSum(items) {
  let total = 0n,
    scale = 1n;
  for (const [, dose] of items) {
    const m = dose.match(/^\s*(\d+(?:[.,]\d+)?)\s*(мл|ml|л|l|cl|сл)\.?\s*$/iu);
    if (!m) continue;
    const value = decimal(m[1]);
    if (!value) continue;
    const [n, d] = value;
    const next = scale > d ? scale : d;
    total =
      total * (next / scale) +
      n *
        (next / d) *
        BigInt(m[2].length === 1 ? 1000 : /^c|^с/i.test(m[2]) ? 10 : 1);
    scale = next;
  }
  return total ? number(total, scale) : "";
}
// These values are shortcuts for the target, never a change to the source yield.
export function batchSizes(base) {
  const ratio = decimal(base);
  if (!ratio?.[0]) return [];
  const [n, d] = ratio;
  return [1n, 2n, 3n, 4n]
    .map((k) => number(n * k, d * 2n))
    .filter((value) => decimal(value) && value.length <= 8);
}
export function portion(items, target, base) {
  const a = decimal(target),
    b = decimal(base);
  if (!a?.[0] || !b?.[0]) return null;
  const x = a[0] * b[1],
    y = b[0] * a[1];
  const unknown = [];
  const scaled = items.map(([name, dose], i) => {
    if (x === y) return [name, dose];
    const apply = (v) => {
      const [n, d] = decimal(v);
      return number(n * x, d * y);
    };
    // Admin-entered quantities can be bare numbers. Preserve that convention
    // without inventing grams or millilitres for an unknown unit.
    if (decimal(dose)) return [name, apply(dose)];
    const m = String(dose ?? "")
      .trim()
      .match(
        /^(\d+(?:[.,]\d+)?)(\s*(?:мл|ml|л|l|cl|сл|г|гр|кг|kg|g|шт|кап(?:ель|ли|ля)?|д[еэ]ш(?:а|ей)?|пак|порц(?:ия|ии)?|ч\.л|ст\.л)\.?)\s*(?:\((\d+(?:[.,]\d+)?)\s+([^()\d]+)\))?$/iu,
      );
    if (!m || !decimal(m[1]) || (m[3] && !decimal(m[3]))) {
      unknown.push(i);
      return [name, "По ТТК: " + (dose || "не указано")];
    }
    return [
      name,
      apply(m[1]) + m[2] + (m[3] ? " (" + apply(m[3]) + " " + m[4] + ")" : ""),
    ];
  });
  return { items: scaled, unknown };
}
