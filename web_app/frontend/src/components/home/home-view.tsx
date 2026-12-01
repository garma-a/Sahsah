"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Hero from "@/components/home/hero";
import SelectionBar from "@/components/home/selection-bar";
import Backdrop from "@/components/brand/backdrop";
import PromotionPopup from "@/components/home/promotion-popup";
import Shelves from "@/components/home/shelves";
import AnnouncementBanner from "@/components/site/announcement-banner";
import SiteFooter from "@/components/site/site-footer";
import SessionDialog from "@/components/setup/session-dialog";
import ErrorBanner from "@/components/ui/error-banner";
import Button from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { currentOwnedRoom } from "@/lib/api/endpoints";
import { isIdentityRejected } from "@/lib/api/problems";
import type { Category, CurrentRoom } from "@/lib/api/types";
import { accountAuth, playerIdentity, usePlayerIdentity } from "@/lib/player-identity";
import { currentPath, signInHref } from "@/lib/safe-link";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { formatDigits } from "@/lib/format";
import { useCategories } from "@/lib/use-categories";
import { useDraft, useDraftApi, useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { BOARD_SIZE } from "@/stores/draft-store";

const lamps = Array.from({ length: 37 }, (_, index) => {
  const horizontal = index / 36;
  // The arch extends 7% past both edges. Place the bulbs along the top half of its ellipse.
  const x = (horizontal - 0.5) / 0.57;
  return { left: `${horizontal * 100}%`, rise: 1 - Math.sqrt(1 - x * x) };
});

export default function HomeView() {
  const router = useRouter();
  const { state, retry } = useCategories();
  const selected = useDraft((s) => s.selected);
  const draft = useDraftApi();
  const identity = useIdentityApi();
  const host = usePlayerIdentity();
  const site = useSiteSettingsState();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;
  const accountReady = useIdentity((s) => s.accountReady);
  const identityReady = useIdentity((s) => s.hydrated);
  const shelvesRef = useRef<HTMLElement>(null);
  const [dialog, setDialog] = useState<"play" | "start" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openRoom, setOpenRoom] = useState<{ accountId: string; room: CurrentRoom } | null>(null);

  const gateReady = Boolean(mode && identityReady && (mode === "preview" || accountReady));
  const categories = state.status === "ready" ? state.categories : [];

  // Drop remembered picks that are no longer on the shelves (archived, or no playable pack).
  useEffect(() => {
    if (state.status !== "ready") return;
    const playable = new Set(state.categories.filter((c) => c.publishedPackCount > 0).map((c) => c.id));
    const current = draft.getState().selected;
    if (current.some((id) => !playable.has(id))) draft.setState({ selected: current.filter((id) => playable.has(id)) });
  }, [state, draft]);

  // A host who left a room open can pick it up again.
  useEffect(() => {
    if (!identityReady || !host) return;
    let cancelled = false;
    currentOwnedRoom(accountAuth(host))
      .then(({ room }) => {
        if (!cancelled) setOpenRoom(room ? { accountId: host.accountId, room } : null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if ("credential" in host && error instanceof ApiError && isIdentityRejected(error.code)) identity.getState().setHost(null);
      });
    return () => {
      cancelled = true;
    };
  }, [identityReady, host, identity]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const scrollToShelves = useCallback(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    shelvesRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    shelvesRef.current?.focus({ preventScroll: true });
  }, []);

  const enter = useCallback((action: "play" | "start") => {
    if (!mode || !identityReady || (mode === "phone" && !accountReady)) return;
    if (playerIdentity(identity.getState(), mode)) {
      if (action === "start") router.push("/new");
      else scrollToShelves();
    } else if (mode === "phone") {
      router.push(signInHref(currentPath()));
    } else {
      setDialog(action);
    }
  }, [mode, identityReady, accountReady, identity, router, scrollToShelves]);

  const toggle = useCallback(
    (category: Category) => {
      const result = draft.getState().toggleCategory(category.id);
      if (result === "full") setNotice(`وصلت لـ ${formatDigits(BOARD_SIZE)} فئات. شيل واحدة الأول عشان تختار غيرها.`);
    },
    [draft],
  );

  const closeDialog = useCallback(() => setDialog(null), []);
  const dialogDone = useCallback(() => {
    const was = dialog;
    setDialog(null);
    if (was === "start") router.push("/new");
    else setTimeout(scrollToShelves, 50);
  }, [dialog, router, scrollToShelves]);

  return (
    <div className="relative isolate min-h-dvh">
      <Backdrop page="home" />
      <AnnouncementBanner />
      <Hero categories={categories} onPlay={() => enter("play")} playDisabled={!gateReady} />
      {site.status === "error" && (
        <div className="relative z-20 mx-auto max-w-lg space-y-3 px-4 py-5 text-center">
          <ErrorBanner>مقدرناش نحمّل إعدادات تسجيل الدخول.</ErrorBanner>
          <Button variant="outline" size="sm" onClick={loadSiteSettings}>جرّب تاني</Button>
        </div>
      )}

      <div className="relative -mt-6 [--arch-rise:62px] lg:-mt-8 lg:[--arch-rise:135px]">
        <div aria-hidden className="pointer-events-none absolute inset-x-[-7%] top-0 h-[calc(var(--arch-rise)+38px)] border-t-[5px] border-cyan [border-top-left-radius:50%_var(--arch-rise)] [border-top-right-radius:50%_var(--arch-rise)] shadow-[0_-34px_0_34px_var(--color-navy)]">
          <div className="h-full border-t-[28px] border-red [border-top-left-radius:inherit] [border-top-right-radius:inherit] lg:border-t-[36px]" />
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0">
          {lamps.map(({ left, rise }, index) => (
            <span
              key={left}
              className="lamp absolute top-[calc(9px+var(--arch-rise)*var(--lamp-rise))] size-4 -translate-x-1/2 motion-reduce:animate-none odd:max-sm:hidden lg:size-6"
              style={{ left, "--lamp-rise": rise, "--lamp-delay": index % 2 === 0 ? "0s" : "-0.6s" } as React.CSSProperties}
            />
          ))}
        </div>
        <div className="relative z-10 flex justify-center px-4 pt-8 lg:pt-10">
          <Button asChild variant="dark" size="sm" className="rounded-panel border-cyan px-7">
            <Link href="/join">عندك كود؟ انضم للعبة</Link>
          </Button>
        </div>

        <main id="shelves" ref={shelvesRef} tabIndex={-1} aria-labelledby="categories-title" className="relative mx-auto mt-5 w-[calc(100%-1.5rem)] max-w-[1280px] scroll-mt-4 pb-14 sm:w-[calc(100%-4rem)] lg:pb-20">
          <div className="card-sa7 p-4 sm:p-7 lg:p-9 [&_section_:is(h3,button)]:scroll-mt-[calc(11rem+env(safe-area-inset-top))]">
            <h2 id="categories-title" className="font-heading text-4xl leading-tight text-red-dark sm:text-5xl">
              اختار {formatDigits(BOARD_SIZE)} فئات
            </h2>
            <p className="mb-5 mt-1">دوس على البوستر عشان تختاره.</p>
            {openRoom && host?.accountId === openRoom.accountId && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-panel border-[3px] border-navy bg-yellow px-5 py-3 shadow-chip">
                <p className="font-heading text-2xl">عندك غرفة مفتوحة</p>
                <Button asChild variant="dark" size="sm">
                  <Link href={`/room/${openRoom.room.roomId}`}>كمّل الغرفة</Link>
                </Button>
              </div>
            )}
            <SelectionBar selected={selected} categories={categories} notice={notice} onStart={() => enter("start")} startDisabled={!gateReady} />
            <Shelves state={state} selected={selected} onToggle={toggle} onRetry={retry} />
          </div>
        </main>
      </div>

      <SiteFooter />
      <PromotionPopup />
      {mode === "preview" && <SessionDialog open={dialog !== null} onClose={closeDialog} onDone={dialogDone} />}
    </div>
  );
}
