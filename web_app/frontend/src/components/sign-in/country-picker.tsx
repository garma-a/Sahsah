"use client";

import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js/mobile";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import Icon from "@/components/brand/icon";
import Button from "@/components/ui/button";
import Input from "@/components/ui/input";
import { formatDigits, toLatinDigits } from "@/lib/format";
import { cn } from "@/lib/utils";

const arabicNames = new Intl.DisplayNames(["ar"], { type: "region" });
const englishNames = new Intl.DisplayNames(["en"], { type: "region" });
const arabicSort = new Intl.Collator("ar");
const pinned = ["EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO", "LB", "LY"];
const pinOrder = new Map(pinned.map((country, index) => [country, index]));

function searchText(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{Mark}/gu, "");
}

function flag(country: CountryCode) {
  return String.fromCodePoint(...Array.from(country, (letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

const countries = getCountries().map((country) => {
  const name = arabicNames.of(country) ?? country;
  return {
    country,
    name,
    search: [name, englishNames.of(country) ?? country, country].map(searchText),
    callingCode: getCountryCallingCode(country),
    flag: flag(country),
  };
}).sort((a, b) =>
  (pinOrder.get(a.country) ?? pinned.length) - (pinOrder.get(b.country) ?? pinned.length) ||
  arabicSort.compare(a.name, b.name),
);

type CountryPickerProps = {
  country: CountryCode;
  disabled: boolean;
  onSelect: (country: CountryCode) => void;
};

export default function CountryPicker({ country, disabled, onSelect }: CountryPickerProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const term = searchText(query.trim());
  const callingTerm = /^\+?([0-9]+)$/.exec(toLatinDigits(term))?.[1];
  const results = !open || !term ? countries : countries.filter((option) =>
    option.search.some((text) => text.includes(term)) ||
    (callingTerm && option.callingCode.startsWith(callingTerm)),
  );
  const active = results[activeIndex];
  const optionId = (value: CountryCode) => `${id}-${value}`;
  const callingCode = `+${formatDigits(getCountryCallingCode(country))}`;

  useEffect(() => {
    if (!open || !dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    search.current?.focus();
  }, [open]);

  function select(value: CountryCode) {
    onSelect(value);
    dialog.current?.close();
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const option = active ?? (term ? results[0] : undefined);
      if (option) select(option.country);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (!results.length) return;
    const next = event.key === "ArrowDown"
      ? Math.min(activeIndex + 1, results.length - 1)
      : activeIndex < 0 ? results.length - 1 : Math.max(activeIndex - 1, 0);
    setActiveIndex(next);
    document.getElementById(optionId(results[next].country))?.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <Button ref={trigger} variant="outline" size="sm" dir="ltr"
        className="h-14 shrink-0 gap-1.5 px-2.5 motion-reduce:transition-none"
        disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-controls={id}
        aria-label={`اختار الدولة، ${arabicNames.of(country) ?? country} ${callingCode}`}
        onClick={() => { setQuery(""); setActiveIndex(-1); setOpen(true); }}>
        <span aria-hidden="true" className="text-lg">{flag(country)}</span>
        <bdi dir="ltr">{callingCode}</bdi>
        <Icon name="back" className="size-3.5 -rotate-90" />
      </Button>
      <dialog ref={dialog} id={id} dir="rtl" aria-labelledby={`${id}-title`}
        className="m-auto w-[min(92vw,28rem)] max-w-none overflow-visible bg-transparent text-navy backdrop:bg-navy/70"
        onClose={() => { setOpen(false); trigger.current?.focus(); }}>
        {open && (
          <div className="card-sa7 flex max-h-[min(78dvh,32rem)] flex-col gap-3 p-3 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id={`${id}-title`} className="font-heading text-3xl">اختار الدولة</h2>
              <Button variant="outline" size="sm" className="px-3 motion-reduce:transition-none"
                onClick={() => dialog.current?.close()}>اقفل</Button>
            </div>
            <label htmlFor={`${id}-search`} className="sr-only">دوّر على دولة أو مفتاحها</label>
            <Input ref={search} id={`${id}-search`} dir={query ? "auto" : "rtl"} role="combobox"
              className="h-12 shrink-0 motion-reduce:transition-none"
              aria-autocomplete="list" aria-expanded="true" aria-controls={`${id}-list`}
              aria-activedescendant={active ? optionId(active.country) : undefined}
              placeholder="دوّر على دولة أو مفتاحها" autoComplete="off" value={query}
              onKeyDown={navigate} onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(-1);
                list.current?.scrollTo({ top: 0 });
              }} />
            <ul ref={list} id={`${id}-list`} role="listbox" aria-labelledby={`${id}-title`}
              className="min-h-0 space-y-1 overflow-y-auto overscroll-contain">
              {results.map((option, index) => (
                <li id={optionId(option.country)} key={option.country} role="option"
                  aria-selected={option.country === country} onClick={() => select(option.country)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2 rounded-panel px-2 py-1.5 text-sm font-bold hover:bg-cream",
                    option.country === country && "bg-yellow hover:bg-yellow",
                    index === activeIndex && "bg-cream ring-2 ring-inset ring-navy",
                  )}>
                  <span aria-hidden="true" className="shrink-0 text-lg">{option.flag}</span>
                  <span>{option.name}</span>
                  <bdi dir="ltr" className="text-[0.8125rem]">{option.country}</bdi>
                  <span className="ms-auto shrink-0 font-extrabold">
                    <bdi dir="ltr">+{formatDigits(option.callingCode)}</bdi>
                  </span>
                </li>
              ))}
            </ul>
            {results.length === 0 && <p role="status" className="px-2 pb-2 text-sm font-bold">ملقيناش دولة بالبحث ده.</p>}
          </div>
        )}
      </dialog>
    </>
  );
}
