/** An international phone or a common Egyptian spelling, normalized to E.164 shape. */
export function normalizePhone(raw: string): string | undefined {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  let phone = cleaned;
  if (cleaned.startsWith("00")) phone = `+${cleaned.slice(2)}`;
  else if (/^20\d{10}$/.test(cleaned)) phone = `+${cleaned}`;
  else if (/^01\d{9}$/.test(cleaned)) phone = `+2${cleaned}`;
  else if (/^1\d{9}$/.test(cleaned)) phone = `+20${cleaned}`;
  return /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : undefined;
}

/** Splits pasted text (one number per line, or separated by commas or spaces). */
export function parsePhoneList(raw: string) {
  const phones = new Set<string>(), invalid: string[] = [];
  for (const token of raw.split(/[\s,;]+/)) {
    if (!token) continue;
    const phone = normalizePhone(token);
    if (phone) phones.add(phone);
    else if (!invalid.includes(token)) invalid.push(token);
  }
  return { phones: [...phones], invalid };
}
