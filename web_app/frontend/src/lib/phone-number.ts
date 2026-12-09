import parsePhoneNumber, { type CountryCode, type E164Number } from "libphonenumber-js/mobile";

function dialedNumber(value: string) {
  // The mobile parser handles both Arabic digit sets. Translate 00 explicitly,
  // since some countries use a different international dial-out prefix.
  return value.replace(/[\s().\-–—]/g, "").replace(/^[0٠۰]{2}/, "+");
}

function parseDialedNumber(dialed: string, defaultCountry?: CountryCode) {
  if (!/^\+?[0-9٠-٩۰-۹]+$/.test(dialed)) return undefined;
  return parsePhoneNumber(dialed, { defaultCountry, extract: false });
}

export function parseInternationalPhone(value: string) {
  const dialed = dialedNumber(value);
  return dialed.startsWith("+") ? parseDialedNumber(dialed) : undefined;
}

export function normalizePhoneNumber(country: CountryCode, value: string): E164Number | null {
  const parsed = parseDialedNumber(dialedNumber(value), country);
  // Match the API's E.164 schema and mobile metadata validation.
  return parsed?.isValid() && /^\+[1-9][0-9]{7,14}$/.test(parsed.number) ? parsed.number : null;
}

export function normalizeEgyptianMobile(value: string): E164Number | null {
  const parsed = parsePhoneNumber(value.trim(), { defaultCountry: "EG", extract: false });
  return parsed?.country === "EG" && parsed.getType() === "MOBILE" && parsed.isValid() && !parsed.ext ? parsed.number : null;
}

export function formatInternationalPhone(phone: string): string {
  return parseInternationalPhone(phone)?.formatInternational() ?? phone;
}
