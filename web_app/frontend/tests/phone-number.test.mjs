import assert from "node:assert/strict";
import { test } from "node:test";
import { formatInternationalPhone, normalizeEgyptianMobile, normalizePhoneNumber, parseInternationalPhone } from "../src/lib/phone-number.ts";

test("contact accepts Egyptian mobile numbers in local, international and Arabic-digit forms", () => {
  for (const value of ["010 1234 5678", "+20 10 1234 5678", "٠١٠ ١٢٣٤ ٥٦٧٨", "+20 010 1234 5678"]) {
    assert.equal(normalizeEgyptianMobile(value), "+201012345678", value);
  }
});

test("contact requires an Egyptian mobile number", () => {
  for (const value of ["+966501234567", "02 2345 6789", "01012345678 ext 2", ""]) {
    assert.equal(normalizeEgyptianMobile(value), null, value);
  }
});

test("accepts the Egyptian forms supported by the sign-in screen", () => {
  for (const value of ["01012345678", "+201012345678", "00201012345678", "١٠١٢٣٤٥٦٧٨", "(٠١٠) ١٢٣٤-٥٦٧٨"]) {
    assert.equal(normalizePhoneNumber("EG", value), "+201012345678", value);
  }
});

test("uses the selected country for a national number", () => {
  assert.equal(normalizePhoneNumber("GB", "07400 123456"), "+447400123456");
  assert.equal(normalizePhoneNumber("US", "(202) 555-0123"), "+12025550123");
  assert.equal(normalizePhoneNumber("NC", "75.12.34"), "+687751234");
  assert.equal(parseInternationalPhone("07400 123456"), undefined);
});

test("detects the country and formats full international numbers", () => {
  for (const value of ["+966501234567", "٠٠٩٦٦ ٥٠ ١٢٣ ٤٥٦٧"]) {
    assert.equal(normalizePhoneNumber("EG", value), "+966501234567");
    assert.equal(parseInternationalPhone(value)?.country, "SA");
  }
  assert.equal(formatInternationalPhone("+966501234567"), "+966 50 123 4567");
});

test("rejects an Egyptian landline and input with extra text", () => {
  assert.equal(normalizePhoneNumber("EG", "02 2345 6789"), null);
  assert.equal(normalizePhoneNumber("EG", "01012345678 ext 2"), null);
});
