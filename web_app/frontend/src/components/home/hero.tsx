"use client";

import Link from "next/link";
import Icon from "@/components/brand/icon";
import Cover from "@/components/brand/cover";
import Logo from "@/components/brand/logo";
import PromoPosterPopup from "@/components/home/promo-poster-popup";
import Ticker from "@/components/home/ticker";
import AccountPill from "@/components/site/account-pill";
import Button from "@/components/ui/button";
import type { Category } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { BOARD_SIZE } from "@/stores/draft-store";

const fanBorders = ["border-red", "border-green", "border-yellow", "border-cyan", "border-cream"];

function Fan({ categories }: { categories: Category[] }) {
  const shown = categories.filter((category) => category.coverUrl).slice(0, fanBorders.length);

  return (
    <div aria-hidden className="relative mx-auto aspect-[4/3] w-full max-w-100">
      {shown.map((category, index) => {
        const offset = index - (shown.length - 1) / 2;
        return (
          <div
            key={category.id}
            className="absolute top-[9%] w-[31%]"
            style={{ left: `${34.5 + offset * 13}%`, transform: `translateY(${Math.abs(offset) * 5}%) rotate(${offset * 8}deg)` }}
          >
            <Cover
              src={category.coverUrl}
              name={category.name}
              tone={index}
              eager={index === Math.floor(shown.length / 2)}
              sizes="(min-width: 1024px) 120px, 55px"
              className={`shadow-chip [&>div:last-child]:sr-only ${fanBorders[index]}`}
            />
          </div>
        );
      })}
    </div>
  );
}

type HeroProps = { categories: Category[]; onPlay: () => void; playDisabled: boolean };

export default function Hero({ categories, onPlay, playDisabled }: HeroProps) {
  return (
    <header className="relative bg-navy text-cream">
      <Ticker className="text-navy" />
      <nav aria-label="التنقل الرئيسي" className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-8">
        <Button asChild variant="yellow" size="sm" className="border-cream">
          <Link href="/" aria-current="page">الرئيسية</Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          <AccountPill />
          <PromoPosterPopup />
          <Button asChild variant="yellow" size="sm" className="border-cream px-3 sm:px-5">
            <Link href="/tokens">توكنز</Link>
          </Button>
          <Button asChild variant="outline" size="icon" className="border-cream">
            <Link href="/settings" aria-label="الإعدادات">
              <Icon name="settings" className="size-5" />
            </Link>
          </Button>
          <Button asChild variant="cyan" size="sm" className="border-cream px-3 sm:px-5">
            <Link href="/contact">تواصل معانا</Link>
          </Button>
        </div>
      </nav>

      <div className="mx-auto grid max-w-[1280px] grid-cols-2 items-center gap-x-3 gap-y-2 px-5 pt-3 text-center lg:min-h-[365px] lg:grid-cols-[1.15fr_1fr_1.15fr] lg:gap-x-8 lg:px-5 lg:pt-0">
        <div className="col-span-2 row-start-2 lg:col-span-1 lg:row-start-1 lg:text-start">
          <h1 className="font-heading text-3xl leading-none sm:text-4xl lg:text-5xl">
            اختار
            <span className="mt-2 block text-6xl text-yellow [text-shadow:3px_4px_0_var(--color-red)] sm:text-7xl lg:text-[clamp(5rem,8vw,8rem)]">
              {formatDigits(BOARD_SIZE)} فئات
            </span>
          </h1>
          <p className="mt-3 text-lg font-extrabold leading-snug sm:text-xl lg:text-[clamp(1.375rem,2vw,1.875rem)]">
            من <bdi dir="ltr">{formatDigits(600)}+</bdi> سؤال.. مستني مين؟
          </p>
        </div>

        <div className="relative isolate row-start-1 grid min-h-36 place-items-center lg:min-h-80">
          <div aria-hidden className="pointer-events-none absolute -inset-x-1/2 -inset-y-1/4 -z-10 bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-cream)_30%,transparent),transparent_68%)]" />
          <Logo eager className="w-28 sm:w-40 lg:w-[min(100%,270px)]" />
        </div>

        <div className="row-start-1">
          <Fan categories={categories} />
        </div>
      </div>

      <div className="relative z-10 mx-auto mt-7 flex max-w-[1280px] justify-center px-4 pb-3 lg:mt-2">
        <Button id="hero-play" onClick={onPlay} disabled={playDisabled} size="xl" className="h-[76px] w-full max-w-[300px] rounded-[32px] text-5xl lg:h-25 lg:max-w-[380px] lg:rounded-[40px] lg:text-6xl">
          العب!
        </Button>
      </div>
    </header>
  );
}
