"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import JoinShell from "@/components/join/join-shell";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import { formatDigits, toLatinDigits } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Players without the link type the six-digit room code here. */
export default function CodeEntry() {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = toLatinDigits(value).replace(/\s/g, "");
    if (!/^[0-9]{6}$/.test(code)) {
      setError("الكود ٦ أرقام. اتأكد منه مع المضيف.");
      return;
    }
    router.push(`/join/${code}`);
  }

  const code = toLatinDigits(value);
  const inBoxes = /^[0-9]{0,6}$/.test(code);
  const digits = formatDigits(code);

  return (
    <JoinShell>
      <form onSubmit={submit} noValidate className="space-y-5">
        <h1 className="text-center font-heading text-3xl min-[375px]:text-4xl">ادخل كود الغرفة</h1>
        <div className="space-y-2">
          <label htmlFor={id} className="block text-center text-sm font-bold">
            الكود ظاهر على شاشة اللي فاتح اللعبة
          </label>
          {/* Draw the boxes around one native field so typing, selection and paste still use one code value. */}
          <div dir="ltr" className="group relative">
            {inBoxes && (
              <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-6 gap-1.5">
                {Array.from({ length: 6 }, (_, index) => (
                  <span
                    key={index}
                    className={cn(
                      "grid place-items-center rounded-xl border-[3px] border-navy bg-white text-3xl font-extrabold",
                      index === Math.min(code.length, 5) && "group-focus-within:border-red",
                      error && "border-red-dark",
                    )}
                  >
                    {digits[index]}
                  </span>
                ))}
              </div>
            )}
            <Input
              id={id}
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className={cn(
                "relative h-[58px] rounded-xl font-extrabold tabular-nums text-3xl",
                inBoxes
                  ? "border-0 bg-transparent text-transparent caret-transparent selection:bg-transparent selection:text-transparent"
                  : "text-center tracking-widest",
              )}
            />
          </div>
          {error && <ErrorBanner id={`${id}-error`}>{error}</ErrorBanner>}
        </div>
        <Button type="submit" size="xl" className="w-full rounded-[24px] px-2">
          كمّل
        </Button>
      </form>
    </JoinShell>
  );
}
