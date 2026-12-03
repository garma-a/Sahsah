import { isValidPhoneNumber } from "libphonenumber-js/mobile";
import { validator } from "../contract.js";

export function codeRequestProblem(value: unknown) {
  const validate = validator("SignInCodeRequest");
  if (!validate(value))
    return validate.errors?.[0]?.instancePath === "/phone" ? "INVALID_PHONE" : "INVALID_INPUT";
  if (!isValidPhoneNumber(value.phone)) return "INVALID_PHONE";
}
