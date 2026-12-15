// One shared formatter: every number the player sees uses Arabic-Indic digits.
const grouped = new Intl.NumberFormat("ar-EG", { useGrouping: true });
const plain = new Intl.NumberFormat("ar-EG", { useGrouping: false });

/** Scores, point values and counts, grouped with the Arabic thousands separator: ١٥٬٠٠٠. */
export function formatNumber(value: number | string): string {
  return grouped.format(typeof value === "string" ? Number(value) : value);
}

/** A team score: zero is written as a word, since the Arabic-Indic zero (٠) reads as a stray dot. */
export function formatScore(value: number | string): string {
  return Number(value) === 0 ? "صفر" : formatNumber(value);
}

/** Digits without grouping, for room codes and counters such as ٣/٦. */
export function formatDigits(value: number | string): string {
  if (typeof value === "number") return plain.format(value);
  return value.replace(/[0-9]/g, (digit) => plain.format(Number(digit)));
}

/** Accepts Latin or Arabic-Indic digits typed by a player and returns Latin digits. */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

const money = new Intl.NumberFormat("ar-EG", { useGrouping: true, maximumFractionDigits: 2 });

/** An EGP amount from piastres: ١٠٠ ج.م, or ٩٩٫٥ ج.م when there are piastres. */
export function formatPrice(minor: number): string {
  return `${money.format(minor / 100)} ج.م`;
}

/** "توكن واحد", "٣ توكنز", "٩٧ توكن": Egyptian Arabic counts use the singular for 0 and above 10. */
export function tokensPhrase(count: number): string {
  return count === 1 ? "توكن واحد" : `${formatScore(count)} ${count === 0 || count > 10 ? "توكن" : "توكنز"}`;
}

/** The word after a count of three or more: the plural for 3 to 10 (and 103 to 110), the singular otherwise. */
function counted(count: number, plural: string, singular: string): string {
  const tail = count % 100;
  return `${formatNumber(count)} ${tail >= 3 && tail <= 10 ? plural : singular}`;
}

/** "ثانية واحدة", "ثانيتين", "٧ ثواني", "٢٠ ثانية". */
export function secondsPhrase(count: number): string {
  return count === 1 ? "ثانية واحدة" : count === 2 ? "ثانيتين" : counted(count, "ثواني", "ثانية");
}

/** "باقة واحدة", "باقتين", "٣ باقات", "١١ باقة". */
export function packsPhrase(count: number): string {
  return count === 1 ? "باقة واحدة" : count === 2 ? "باقتين" : counted(count, "باقات", "باقة");
}
