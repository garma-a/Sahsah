import Input from "@/components/ui/input";
import { formatDigits, toLatinDigits } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  value: string;
  invalid?: boolean;
  errorId?: string;
  autoComplete?: "off" | "one-time-code";
  disabled?: boolean;
  onChange: (value: string) => void;
};

/** One native field handles typing, selection, paste and OTP autofill across six visual boxes. */
export default function DigitInput({ id, value, invalid, errorId, autoComplete = "off", disabled, onChange }: Props) {
  const code = toLatinDigits(value);
  const inBoxes = /^[0-9]{0,6}$/.test(code);
  const digits = formatDigits(code);

  return (
    <div dir="ltr" className="group relative">
      {inBoxes && (
        <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-6 gap-1.5">
          {Array.from({ length: 6 }, (_, index) => (
            <span
              key={index}
              className={cn(
                "grid place-items-center rounded-xl border-[3px] border-navy bg-white text-3xl font-extrabold",
                index === Math.min(code.length, 5) && "group-focus-within:border-red",
                invalid && "border-red-dark",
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
        autoComplete={autoComplete}
        maxLength={12}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        className={cn(
          "relative h-[58px] rounded-xl font-extrabold tabular-nums text-3xl",
          inBoxes
            ? "border-0 bg-transparent text-transparent caret-transparent selection:bg-transparent selection:text-transparent"
            : "text-center tracking-widest",
        )}
      />
    </div>
  );
}
