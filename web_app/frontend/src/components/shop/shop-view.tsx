"use client";

import Link from "next/link";
import Icon from "@/components/brand/icon";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import { problemMessage } from "@/lib/api/problems";
import type { ShopPricing } from "@/lib/api/types";
import { formatDigits, formatPrice, formatScore } from "@/lib/format";
import { useSiteSettings } from "@/lib/use-site-settings";
import { cn } from "@/lib/utils";
import { useIdentity } from "@/providers/game-store-provider";
import { useShopCheckout } from "./use-shop-checkout";

/** "لعبة", "لعبتين", "ألعاب" or "لعبة" again from eleven, as Egyptian Arabic counts games. */
function gamesWord(quantity: number) {
  if (quantity === 2) return "لعبتين";
  return quantity >= 3 && quantity <= 10 ? "ألعاب" : "لعبة";
}
function gamesPhrase(quantity: number) {
  if (quantity === 1) return "لعبة واحدة";
  if (quantity === 2) return "لعبتين";
  return `${formatDigits(quantity)} ${gamesWord(quantity)}`;
}

function tokensPhrase(count: number) {
  return count === 1 ? "توكن واحد" : `${formatScore(count)} ${count === 0 || count > 10 ? "توكن" : "توكنز"}`;
}

/** The design's "رصيدك دلوقتي" chip: only for a signed-in player whose balance the API reported. */
function BalanceChip() {
  const mode = useSiteSettings()?.identityMode;
  const accountReady = useIdentity((state) => state.accountReady);
  const balance = useIdentity((state) => state.account?.tokenBalance);
  if (mode !== "phone" || !accountReady || typeof balance !== "number") return null;
  const tokens = tokensPhrase(balance);
  return (
    <span className="inline-flex items-center gap-2 self-start rounded-pill border-[3px] border-navy bg-yellow px-4 py-0.5 text-lg font-extrabold text-navy">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v10M9 9.5h4.5a2 2 0 0 1 0 4H10a2 2 0 0 0 0 4h5" />
      </svg>
      رصيدك دلوقتي: {tokens}
    </span>
  );
}

const COINS = [
  { colour: "bg-cyan", place: "left-0 top-[40%]" },
  { colour: "bg-yellow", place: "left-[30%] top-[13%]" },
  { colour: "bg-red", place: "left-[60%] top-[43%]" },
];

/** The Buy screen (design SS-12): pick a bundle or any count, and see the server's price for it. */
export default function ShopView({ pricing, initialCode, initialQuantity }: { pricing: ShopPricing; initialCode: string; initialQuantity?: number }) {
  const { quotes, minQuantity, maxQuantity } = pricing;
  const bundles = pricing.bundles ?? pricing.bundleQuantities.map((quantity) => ({ quantity }));
  const checkout = useShopCheckout(pricing, initialCode, initialQuantity);
  const { quantity, quote, pending, confirmation, ordering, quoting } = checkout;
  const quoteFor = (q: number) => quotes.find((item) => item.quantity === q);
  const selected = quote ?? (pending || (checkout.signedIn && checkout.needsQuote) || checkout.giftEnabled ? undefined : quoteFor(quantity));
  const free = quote?.totalMinor === 0;
  const locked = Boolean(ordering || pending);
  // A positive total cannot be paid when this server has no Paymob configuration.
  // Only an explicit false disables payment, so a server without the field (mixed deploy) keeps checkout.
  const paymentComing = pricing.paymentAvailable === false && checkout.mode === "phone" && !confirmation && !pending && !quoting &&
    (selected?.totalMinor ?? 0) > 0;

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="shop-title" className="relative isolate flex items-center gap-10 overflow-hidden rounded-[30px] border-4 border-cyan bg-navy px-6 py-10 text-cream shadow-[0_0_0_4px_var(--color-navy)] sm:px-12 lg:min-h-[470px] lg:px-14">
        <div
          aria-hidden
          className="absolute -top-20 left-[8%] -z-10 hidden aspect-[52/56] w-[36%] rounded-full md:block"
          style={{ background: "repeating-conic-gradient(from 0deg at 50% 50%, color-mix(in srgb, var(--color-yellow) 12%, transparent) 0 6deg, transparent 6deg 16deg)" }}
        />
        <div className="flex flex-1 flex-col gap-4">
          <BalanceChip />
          <h1 id="shop-title" className="font-heading text-5xl leading-[1.05] sm:text-6xl lg:text-[5rem]">
            توكن واحد
            <span className="block text-yellow">= لعبة واحدة</span>
          </h1>
          <p className="text-lg font-extrabold leading-relaxed sm:text-[1.375rem]">التوكنز مبتخلصش. اشتري دلوقتي والعب وقت ما تحب</p>
        </div>
        <div aria-hidden className="relative hidden aspect-[4/3] w-[min(400px,34%)] shrink-0 md:block">
          {bundles.slice(0, COINS.length).map(({ quantity }, i) => (
            <span
              key={quantity}
              className={cn(
                "absolute flex aspect-square w-[37.5%] items-center justify-center rounded-full border-[6px] border-navy font-sans text-[clamp(2.5rem,5vw,4.5rem)] font-extrabold text-navy shadow-[0_10px_0_var(--color-navy),inset_0_0_0_10px_color-mix(in_srgb,var(--color-cream)_35%,transparent)]",
                COINS[i]?.colour,
                COINS[i]?.place,
              )}
            >
              {formatDigits(quantity)}
            </span>
          ))}
        </div>
      </section>

      {bundles.length > 0 && (
        <section aria-labelledby="bundles-title" className="flex flex-col gap-4">
          <h2 id="bundles-title" className="text-2xl font-extrabold sm:text-[1.625rem]">
            اختار عدد الألعاب
          </h2>
          <div className="grid gap-5 sm:grid-cols-3 sm:gap-6">
            {bundles.map(({ quantity: q }) => {
              const offer = quoteFor(q);
              const active = q === quantity;
              if (!offer) return null;
              return (
                <button
                  key={q}
                  type="button"
                  aria-pressed={active}
                  onClick={() => checkout.selectQuantity(q)}
                  disabled={locked}
                  className={cn(
                    "flex h-[130px] items-stretch rounded-2xl text-navy transition-[translate,filter] duration-150 focus-visible:ring-[6px] focus-visible:ring-yellow focus-visible:outline-none",
                    active ? "-translate-y-1.5 drop-shadow-[0_8px_0_var(--color-navy)]" : "drop-shadow-[0_6px_0_var(--color-navy)] hover:-translate-y-0.5",
                  )}
                >
                  <span className={cn("flex flex-1 flex-col items-center justify-center rounded-e-2xl border-4 border-e-[3px] border-navy border-e-dashed", active ? "bg-red" : "bg-cyan")}>
                    <span className="text-[3.5rem] leading-none font-extrabold">{formatDigits(q)}</span>
                    <span className="text-[1.0625rem] font-extrabold">{gamesWord(q)}</span>
                  </span>
                  <span className={cn("flex w-[42%] max-w-[150px] flex-col items-center justify-center rounded-s-2xl border-4 border-s-0 border-navy", active ? "bg-yellow" : "bg-white")}>
                    {offer.tierReductionMinor > 0 && (
                      <s className="text-base font-bold opacity-70">{formatPrice(offer.subtotalMinor)}</s>
                    )}
                    <span className="text-[1.625rem] font-extrabold sm:text-[1.875rem]">{formatPrice(offer.totalMinor)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[760fr_496fr]">
        <section aria-labelledby="summary-title" className="card-sa7 flex flex-col gap-5 px-6 py-6 sm:px-8">
          <h2 id="summary-title" className="sr-only">
            ملخص الطلب
          </h2>
          {selected && (
            <dl aria-live="polite" className="flex flex-col gap-2 text-xl font-extrabold">
              <div className="flex justify-between gap-4">
                <dt>{gamesPhrase(quantity)}</dt>
                <dd>{formatPrice(selected.subtotalMinor)}</dd>
              </div>
              {selected.tierReductionMinor > 0 && (
                <div className="flex justify-between gap-4 text-[color-mix(in_srgb,var(--color-green)_55%,var(--color-navy))]">
                  <dt>خصم الكمية ({formatDigits(selected.tierDiscountBps / 100)}٪)</dt>
                  <dd>− {formatPrice(selected.tierReductionMinor)}</dd>
                </div>
              )}
              {quote && quote.promoReductionMinor > 0 && (
                <div className="flex justify-between gap-4 text-[color-mix(in_srgb,var(--color-green)_55%,var(--color-navy))]">
                  <dt>خصم الكود ({formatDigits(quote.promoDiscountBps / 100)}٪)</dt>
                  <dd>− {formatPrice(quote.promoReductionMinor)}</dd>
                </div>
              )}
              {quote?.giftReductionMinor !== undefined && quote.giftReductionMinor > 0 && (
                <div className="flex justify-between gap-4">
                  <dt>خصم الهدية ({formatDigits((quote.giftDiscountBps ?? 0) / 100)}٪)</dt>
                  <dd>− {formatPrice(quote.giftReductionMinor)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4 border-t-[3px] border-dashed border-navy pt-3 text-[1.75rem]">
                <dt>الإجمالي</dt>
                <dd>{formatPrice(selected.totalMinor)}</dd>
              </div>
            </dl>
          )}
          {checkout.mode === "phone" && (
            <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); checkout.apply(); }}>
              <label className="font-extrabold" htmlFor="shop-promo">كود الخصم</label>
              <div className="flex items-center gap-3">
                <Input
                  id="shop-promo"
                  dir="ltr"
                  maxLength={64}
                  autoComplete="off"
                  spellCheck={false}
                  value={checkout.code}
                  disabled={locked}
                  onChange={(event) => checkout.editCode(event.target.value)}
                />
                <Button type="submit" variant="dark" size="sm" disabled={!checkout.code.trim() || !checkout.accountReady || quoting || locked}>
                  طبّق
                </Button>
              </div>
            </form>
          )}
          {checkout.mode === "phone" && !checkout.signedIn && checkout.accountReady && (
            <p className="flex items-center gap-2 font-bold"><Icon name="gift" className="size-6 shrink-0 text-red" />عايز تبعت توكنز هدية لصاحبك؟ سجّل دخول الأول.</p>
          )}
          {checkout.mode === "phone" && checkout.signedIn && (
            <fieldset className="flex flex-col gap-3 rounded-panel border-[3px] border-dashed border-red bg-red/5 p-3" disabled={locked}>
              <label className="flex cursor-pointer items-center gap-3 font-extrabold">
                <input type="checkbox" className="size-5 accent-red" checked={checkout.giftEnabled} onChange={(event) => checkout.setGiftEnabled(event.target.checked)} />
                <Icon name="gift" className="size-7 shrink-0 text-red" />
                <span>
                  <span className="block text-lg">ابعتها هدية لصاحبك</span>
                  <span className="block text-sm font-bold">بعد الدفع، التوكنز بتوصل لحساب صاحبك على رقم موبايله.</span>
                </span>
              </label>
              {checkout.giftEnabled && (
                <>
                  <label className="font-bold" htmlFor="gift-phone">رقم موبايل صاحبك</label>
                  <Input id="gift-phone" type="tel" dir="ltr" maxLength={32} value={checkout.phone}
                    onChange={(event) => checkout.setPhone(event.target.value)} />
                </>
              )}
            </fieldset>
          )}
          {quoting && <p role="status" className="font-bold">بنحسب إجمالي الطلب…</p>}
          {checkout.issue && <ErrorBanner>{checkout.issue}</ErrorBanner>}
          {checkout.limitOrderId && (
            <Button asChild variant="dark" size="sm">
              <Link href={`/tokens/checkout?order=${checkout.limitOrderId}`}>شوف آخر طلب مفتوح</Link>
            </Button>
          )}
          {pending && !ordering && !confirmation && (
            <p className="font-bold">
              {pending.orderId
                ? `في طلب مفتوح لعدد ${gamesPhrase(pending.quantity)}. كمّل الدفع منه. لو بدأت طلب جديد، الطلب القديم يفضل مفتوح وأي دفع عليه هيتحسب.`
                : `في طلب لسه محتاج تتأكد منه لعدد ${gamesPhrase(pending.quantity)}.`}
            </p>
          )}
          {pending?.orderId && !ordering && !confirmation && (
            <Button type="button" variant="dark" size="sm" onClick={checkout.startNewOrder}>ابدأ طلب جديد</Button>
          )}
          {!checkout.issue && !quote && !quoting && !pending && selected?.totalMinor === 0 && (
            <p className="font-bold">{problemMessage("SHOP_ZERO_COST_UNAVAILABLE", 409)}</p>
          )}
          {confirmation && (
            <p role="status" className="rounded-panel border-[3px] border-navy bg-green px-4 py-3 font-extrabold">
              اتضاف لحسابك {tokensPhrase(confirmation.quote.quantity)}.
              {typeof confirmation.balance === "number" && (
                <span className="block">رصيدك دلوقتي: {tokensPhrase(confirmation.balance)}.</span>
              )}
            </p>
          )}
          <div className="flex flex-col gap-2">
            {!confirmation && (
              <Button type="button" size="xl" disabled={ordering || !checkout.canOrder || paymentComing} onClick={checkout.order}
                aria-describedby={paymentComing ? "pay-note" : undefined} className="h-[70px] w-full rounded-3xl px-4 text-2xl sm:text-[2rem]">
                {ordering ? "ثانية…" : pending?.orderId ? "كمّل الدفع" : pending ? "اتأكد من طلب التوكنز" : !checkout.signedIn && checkout.mode === "phone" && !paymentComing ? "سجّل دخولك عشان تكمل" : free ? (checkout.giftEnabled ? "ابعت الهدية" : "خد التوكنز ببلاش") : `ادفع ${selected ? formatPrice(selected.totalMinor) : ""} ←`}
              </Button>
            )}
            {checkout.mode === "preview" && <p className="text-center font-bold">{problemMessage("PAYMENT_NOT_AVAILABLE", 409)}</p>}
            {paymentComing && (
              <p id="pay-note" className="text-center text-base font-bold">{problemMessage("PAYMENT_NOT_AVAILABLE", 409)}</p>
            )}
          </div>
        </section>

        <section aria-labelledby="count-title" className="card-sa7 order-first flex flex-col lg:order-none justify-center gap-4 px-6 py-6 sm:px-8">
          <div>
            <h2 id="count-title" className="text-xl font-extrabold sm:text-2xl">
              عايز عدد تاني؟
            </h2>
            <p className="mt-1 text-base font-semibold">
              من {formatDigits(minQuantity)} لـ {formatDigits(maxQuantity)} لعبة. سعر التوكن {formatPrice(pricing.unitPriceMinor)}.
            </p>
          </div>
          <div className="flex items-center justify-center gap-4">
            <Button type="button" variant="outline" size="icon" aria-label="زوّد لعبة" onClick={() => checkout.selectQuantity(quantity + 1)} disabled={locked || quantity >= maxQuantity}>
              +
            </Button>
            <output aria-live="polite" aria-label="عدد الألعاب" className="flex h-14 min-w-24 items-center justify-center rounded-[14px] border-4 border-navy bg-yellow px-4 text-3xl font-extrabold">
              {formatDigits(quantity)}
            </output>
            <Button type="button" variant="outline" size="icon" aria-label="قلّل لعبة" onClick={() => checkout.selectQuantity(quantity - 1)} disabled={locked || quantity <= minQuantity}>
              −
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
