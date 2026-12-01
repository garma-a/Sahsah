import { toLatinDigits } from "./format";

export function egyptianMobile(value: string): string | null {
  const digits = toLatinDigits(value).replace(/[\s-]/g, "");
  const national = digits.replace(/^(?:\+20|0020|0)/, "");
  return /^1[0125][0-9]{8}$/.test(national) ? `+20${national}` : null;
}
