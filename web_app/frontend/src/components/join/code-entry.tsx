"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import JoinShell from "@/components/join/join-shell";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { toLatinDigits } from "@/lib/format";
import DigitInput from "@/components/join/digit-input";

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

  return (
    <JoinShell>
      <form onSubmit={submit} noValidate className="space-y-5">
        <h1 className="text-center font-heading text-3xl min-[375px]:text-4xl">ادخل كود الغرفة</h1>
        <div className="space-y-2">
          <label htmlFor={id} className="block text-center text-sm font-bold">
            الكود ظاهر على شاشة اللي فاتح اللعبة
          </label>
          <DigitInput id={id} value={value} invalid={Boolean(error)} errorId={`${id}-error`} onChange={(next) => {
            setValue(next);
            setError(null);
          }} />
          {error && <ErrorBanner id={`${id}-error`}>{error}</ErrorBanner>}
        </div>
        <Button type="submit" size="xl" className="w-full rounded-[24px] px-2">
          كمّل
        </Button>
      </form>
    </JoinShell>
  );
}
