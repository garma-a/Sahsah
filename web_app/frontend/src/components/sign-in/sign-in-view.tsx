"use client";

import { getExampleNumber, type CountryCode } from "libphonenumber-js/mobile";
import mobileExamples from "libphonenumber-js/examples.mobile.json";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import DigitInput from "@/components/join/digit-input";
import JoinShell from "@/components/join/join-shell";
import CountryPicker from "@/components/sign-in/country-picker";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import { getMe, sendSignInCode, signUp, verifySignInCode } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import { problemMessage } from "@/lib/api/problems";
import type { SignInCodeSent, SignInSuccess } from "@/lib/api/types";
import { exchangeCustomToken, firebaseAccountAuth } from "@/lib/firebase-session";
import { formatDigits, toLatinDigits } from "@/lib/format";
import { formatInternationalPhone, normalizePhoneNumber, parseInternationalPhone } from "@/lib/phone-number";
import { accountSummary } from "@/lib/player-identity";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";

type Step =
  | { name: "phone" }
  | { name: "code"; phone: string; challenge: SignInCodeSent; unusable?: boolean }
  | { name: "profile"; ticket: string; expired?: boolean };
type Busy = "send" | "verify" | "profile";
type Issue = { text: string; input?: boolean; delivery?: boolean };

function phonePlaceholder(country: CountryCode) {
  if (country === "EG") return "٠١٠١٢٣٤٥٦٧٨";
  const example = getExampleNumber(country, mobileExamples)?.formatNational().replace(/\D/g, "");
  return example && normalizePhoneNumber(country, example) ? formatDigits(example) : "…";
}

export default function SignInView({ next }: { next: string }) {
  const site = useSiteSettingsState();
  const ready = useIdentity((state) => state.accountReady);
  const account = useIdentity((state) => state.account);
  const router = useRouter();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;

  useEffect(() => {
    if (mode === "phone" && account) router.replace(next);
  }, [mode, account, router, next]);

  return (
    <JoinShell>
      {mode === "phone" && ready && !account ? (
        <SignInForm next={next} />
      ) : (
        <div className="space-y-5 text-center">
          <h1 className="font-heading text-4xl">سجّل دخول</h1>
          {site.status === "error" ? (
            <>
              <ErrorBanner>مقدرناش نعرف تسجيل الدخول متاح إزاي دلوقتي.</ErrorBanner>
              <Button onClick={loadSiteSettings}>جرّب تاني</Button>
            </>
          ) : mode === "preview" ? (
            <>
              <p>تسجيل الدخول بالموبايل لسه مش متاح.</p>
              <Button asChild><Link href={next}>ارجع</Link></Button>
            </>
          ) : <p role="status">ثانية…</p>}
        </div>
      )}
    </JoinShell>
  );
}

function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const identity = useIdentityApi();
  const keys = useIntentKeys();
  const fieldId = useId();
  const errorId = useId();
  const busyRef = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const previousStep = useRef<Step["name"]>("phone");
  const [step, setStep] = useState<Step>({ name: "phone" });
  const [country, setCountry] = useState<CountryCode>("EG");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<Busy | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [cooldown, setCooldown] = useState<{ phone: string; until: number } | null>(null);
  const [remaining, setRemaining] = useState(0);
  const currentPhone = step.name === "code" ? step.phone : normalizePhoneNumber(country, phone);
  const until = cooldown?.phone === currentPhone ? cooldown?.until : undefined;

  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [until]);

  useEffect(() => {
    if (previousStep.current === step.name) return;
    previousStep.current = step.name;
    heading.current?.focus();
  }, [step.name]);

  const seconds = until ? remaining : 0;
  const countdown = seconds > 0 ? `تقدر تطلب كود جديد بعد ${formatDigits(seconds)} ث` : null;

  function waitUntil(number: string, value?: string) {
    const deadline = value ? Date.parse(value) : NaN;
    if (!Number.isFinite(deadline)) return;
    setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    setCooldown({ phone: number, until: deadline });
  }

  async function run(action: Busy, task: () => Promise<void>, failure?: (error: ApiError) => void) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(action);
    setIssue(null);
    try {
      await task();
    } catch (error) {
      setIssue({ text: messageOf(error) });
      if (error instanceof ApiError) failure?.(error);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function send(number: string) {
    if (cooldown?.phone === number && cooldown.until > Date.now()) return;
    const signature = `send:${number}`;
    await run("send", async () => {
      const challenge = await sendSignInCode({ phone: number }, keys.key(signature));
      keys.done(signature);
      waitUntil(number, challenge.resendAfter);
      setCode("");
      setStep({ name: "code", phone: number, challenge });
    }, (error) => {
      // An uncertain response keeps the key. A reported refusal permits a new send when retried.
      if ((error.status >= 400 && error.status < 500) ||
          ["OTP_DELIVERY_FAILED", "OTP_SENDING_PAUSED", "SERVICE_UNAVAILABLE"].includes(error.code)) {
        keys.done(signature);
      }
      waitUntil(number, error.body?.retryAt);
      if (error.code === "OTP_DELIVERY_FAILED" || error.code === "OTP_RECIPIENT_UNREACHABLE") {
        setStep({ name: "phone" });
        setIssue({ text: error.message, delivery: true });
      } else if (error.code === "INVALID_PHONE") {
        setIssue({ text: error.message, input: true });
      }
    });
  }

  async function complete(result: SignInSuccess) {
    await exchangeCustomToken(result.customToken);
    const account = accountSummary(await getMe(firebaseAccountAuth(result.account.accountId)));
    identity.setState({ account, accountReady: true });
    router.replace(next);
  }

  function updatePhone(value: string, formatNational = false) {
    const international = parseInternationalPhone(value);
    if (international?.country) {
      setCountry(international.country);
      if (formatNational && international.isValid()) {
        value = formatDigits(international.formatNational().replace(/\D/g, ""));
      }
    }
    setPhone(value);
  }

  function selectCountry(nextCountry: CountryCode) {
    if (nextCountry === country) return;
    const international = parseInternationalPhone(phone);
    if (international) setPhone(formatDigits(international.nationalNumber));
    setCountry(nextCountry);
    setIssue(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    if (step.name === "phone") {
      // Read the field in case browser autofill hasn't dispatched an input event.
      const value = phoneInput.current?.value ?? phone;
      if (value !== phone) updatePhone(value, true);
      const number = value === phone ? currentPhone : normalizePhoneNumber(country, value);
      if (number) await send(number);
      else setIssue({ text: problemMessage("INVALID_PHONE", 400), input: true });
      return;
    }
    if (step.name === "code") {
      if (step.unusable) return;
      const digits = toLatinDigits(code).replace(/\s/g, "");
      if (!/^[0-9]{6}$/.test(digits)) {
        setIssue({ text: "اكتب كود واتساب كامل، ٦ أرقام.", input: true });
        return;
      }
      const { challengeId } = step.challenge;
      const signature = `verify:${challengeId}:${digits}`;
      await run("verify", async () => {
        const result = await verifySignInCode({ challengeId, code: digits }, keys.key(signature));
        if (result.outcome === "profile_required") {
          keys.done(signature);
          setCode("");
          setStep({ name: "profile", ticket: result.signUpTicket });
        } else {
          await complete(result);
          keys.done(signature);
        }
      }, (error) => {
        if (error.code === "CODE_INCORRECT") setIssue({ text: error.message, input: true });
        if (error.code === "CODE_EXPIRED" || error.code === "CODE_ATTEMPTS_EXHAUSTED") {
          setStep({ ...step, unusable: true });
        }
      });
      return;
    }

    if (step.expired) return;
    const displayName = name.trim();
    if (!displayName || displayName.length > 80) {
      setIssue({ text: "اكتب اسمك من ١ لـ٨٠ حرف.", input: true });
      return;
    }
    const signature = `account:${step.ticket}:${displayName}`;
    await run("profile", async () => {
      const result = await signUp({ signUpTicket: step.ticket, displayName }, keys.key(signature));
      await complete(result);
      keys.done(signature);
    }, (error) => {
      if (error.code === "SIGN_UP_EXPIRED") setStep({ ...step, expired: true });
    });
  }

  function back() {
    if (busyRef.current) return;
    setCode("");
    setName("");
    setIssue(null);
    setStep({ name: "phone" });
  }

  const invalid = issue?.input || undefined;
  const title = step.name === "code" ? "اكتب كود واتساب" : step.name === "profile" ? "اسمك إيه؟" : "سجّل دخول";
  return (
    <form onSubmit={submit} noValidate aria-describedby={issue ? errorId : undefined} className="space-y-5 text-navy">
      <h1 ref={heading} tabIndex={-1} className="text-center font-heading text-4xl">{title}</h1>
      {step.name === "phone" && (
        <div className="space-y-2">
          <label htmlFor={fieldId} className="block text-lg font-extrabold">رقم موبايلك</label>
          <div dir="ltr" className="flex items-center gap-2.5">
            <CountryPicker country={country} disabled={Boolean(busy)} onSelect={selectCountry} />
            <Input ref={phoneInput} id={fieldId} dir="ltr" type="tel" autoComplete="tel"
              className="min-w-0 px-3 motion-reduce:transition-none" placeholder={phonePlaceholder(country)}
              value={phone} disabled={Boolean(busy)}
              aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => { updatePhone(event.target.value); setIssue(null); }}
              onBlur={(event) => updatePhone(event.target.value, true)} />
          </div>
          <p className="text-sm font-semibold">هنبعتلك كود على واتساب.</p>
        </div>
      )}
      {step.name === "code" && (
        <div className="space-y-2 text-center">
          <p className="font-semibold">
            بعتنا الكود على <bdi dir="ltr" className="[unicode-bidi:isolate-override]">{formatDigits(formatInternationalPhone(step.phone))}</bdi>
          </p>
          <Button variant="link" size="sm" onClick={back} disabled={Boolean(busy)}>غيّر الرقم</Button>
          <label htmlFor={fieldId} className="block text-sm font-bold">الكود اللي وصلك</label>
          <DigitInput id={fieldId} value={code} autoComplete="one-time-code" invalid={invalid} errorId={errorId}
            disabled={Boolean(busy) || step.unusable}
            onChange={(value) => { setCode(toLatinDigits(value).replace(/\s/g, "")); setIssue(null); }} />
        </div>
      )}
      {step.name === "profile" && (
        <div className="space-y-2">
          <label htmlFor={fieldId} className="block text-lg font-extrabold">الاسم اللي هيظهر للاعبين</label>
          <Input key="name" id={fieldId} autoComplete="nickname" value={name} maxLength={80} disabled={Boolean(busy) || step.expired}
            aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
            onChange={(event) => { setName(event.target.value); setIssue(null); }} />
          <p className="text-sm font-semibold">
            بالمتابعة إنت موافق على <Link className="underline" href="/terms">الشروط</Link> و<Link className="underline" href="/privacy">سياسة الخصوصية</Link>
          </p>
        </div>
      )}
      {issue && <ErrorBanner id={errorId}>{issue.text}</ErrorBanner>}
      {step.name === "profile" && step.expired ? (
        <Button size="xl" className="w-full rounded-[24px] px-2" onClick={back}>ابدأ من الأول</Button>
      ) : (
        <Button type="submit" size="xl" className="w-full rounded-[24px] px-2 motion-reduce:transition-none"
          disabled={Boolean(busy) || (step.name === "phone" && Boolean(seconds)) || (step.name === "code" && step.unusable)}>
          {busy === "send" ? "بنبعت الكود…" : busy ? "ثانية…" : step.name === "phone" ? "ابعت الكود" : "كمّل"}
        </Button>
      )}
      {busy && <span role="status" className="sr-only">{busy === "send" ? "بنبعت الكود…" : "ثانية…"}</span>}
      {countdown && step.name !== "profile" && <p className="text-center text-sm font-bold">{countdown}</p>}
      {step.name === "code" && (
        <div className="text-center">
          <Button variant="outline" size="sm" disabled={Boolean(busy) || Boolean(seconds)} onClick={() => void send(step.phone)}>
            ابعت كود تاني
          </Button>
        </div>
      )}
      {issue?.delivery && <div className="text-center"><Button asChild variant="link" size="sm"><Link href="/contact">تواصل معانا</Link></Button></div>}
    </form>
  );
}
