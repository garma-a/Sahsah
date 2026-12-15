"use client";

import { Trophy } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SignOut } from "@/components/account/account-controls";
import ProfileAvatar from "@/components/brand/profile-avatar";
import Cover from "@/components/brand/cover";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { accountHistory } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import type { AccountGame, AccountHistory, AvatarKey, Category } from "@/lib/api/types";
import { formatNumber, formatScore, packsPhrase, tokensPhrase } from "@/lib/format";
import { accountAuth, usePlayerIdentity } from "@/lib/player-identity";
import { signInHref } from "@/lib/safe-link";
import { useCategories } from "@/lib/use-categories";
import { useOwnedRoom } from "@/lib/use-owned-room";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { cn } from "@/lib/utils";
import { useIdentity } from "@/providers/game-store-provider";

type HistoryState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; first: AccountHistory; games: AccountGame[]; nextCursor?: string; more: "idle" | "loading" | "error" };

const dateFormat = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", year: "numeric" });

export default function AccountView() {
  const next = usePathname();
  const site = useSiteSettingsState();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;
  const accountReady = useIdentity((s) => s.accountReady);
  const hydrated = useIdentity((s) => s.hydrated);
  const account = useIdentity((s) => s.account);
  const player = usePlayerIdentity();

  if (site.status === "error") {
    return (
      <div className="card-sa7 space-y-3 p-6">
        <ErrorBanner>مقدرناش نحمّل الصفحة. اتأكد من النت وجرّب تاني.</ErrorBanner>
        <Button variant="dark" size="sm" onClick={loadSiteSettings}>جرّب تاني</Button>
      </div>
    );
  }
  if (!hydrated || !mode || (mode === "phone" && !accountReady)) return <p role="status" className="card-sa7 p-6">ثانية…</p>;
  if (!player) {
    return (
      <section className="card-sa7 mx-auto max-w-xl space-y-4 p-6 text-center sm:p-10">
        <h1 className="font-heading text-4xl">حسابي</h1>
        <p className="font-semibold">سجّل دخول عشان تشوف رصيدك وألعابك والباقات اللي لعبتها.</p>
        {mode === "phone" && <Button asChild variant="dark"><Link href={signInHref(next)}>سجّل دخول</Link></Button>}
      </section>
    );
  }
  return <SignedIn key={player.accountId} player={player} balance={account?.tokenBalance} mode={mode} />;
}

type Player = { accountId: string; credential?: string; displayName: string; avatarKey?: AvatarKey | null };

function SignedIn({ player, balance, mode }: { player: Player; balance?: number; mode: string }) {
  const [history, setHistory] = useState<HistoryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { lookup: owned } = useOwnedRoom(player);
  const { state: catalog, retry: retryCatalog } = useCategories();
  // A reload of page one (retry, renewed credential) makes any older-page reply stale.
  const generation = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    generation.current += 1;
    accountHistory(accountAuth(player), undefined, controller.signal)
      .then((first) => setHistory({ status: "ready", first, games: first.items, nextCursor: first.nextCursor, more: "idle" }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setHistory({ status: "error", message: messageOf(error) });
      });
    return () => controller.abort();
    // The player object changes identity on every store update; the account and credential are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.accountId, player.credential, attempt]);

  async function loadMore() {
    if (history.status !== "ready" || !history.nextCursor || history.more === "loading") return;
    const cursor = history.nextCursor;
    const asked = generation.current;
    const fresh = (current: HistoryState) => generation.current === asked && current.status === "ready" && current.nextCursor === cursor;
    setHistory({ ...history, more: "loading" });
    try {
      const page = await accountHistory(accountAuth(player), cursor);
      setHistory((current) => fresh(current) && current.status === "ready"
        ? { ...current, games: [...current.games, ...page.items], nextCursor: page.nextCursor, more: "idle" }
        : current);
    } catch {
      setHistory((current) => (fresh(current) && current.status === "ready" ? { ...current, more: "error" } : current));
    }
  }

  const ready = history.status === "ready" ? history : null;
  const room = owned?.status === "ready" ? owned.room : undefined;
  const categories = catalog.status === "ready" ? new Map(catalog.categories.map((c) => [c.id, c])) : null;

  return (
    <div className="space-y-6">
      <h1 className="sr-only">حسابي</h1>
      <ul className="grid gap-4 sm:grid-cols-3">
        <Stat tone="bg-yellow" label="رصيدك" value={typeof balance === "number" ? tokensPhrase(balance) : "—"}>
          <Button asChild variant="outline" size="sm" className="bg-cream"><Link href="/tokens">اشتري</Link></Button>
        </Stat>
        <Stat tone="bg-cyan" label="لعبت" value={ready ? games(ready.first.gamesPlayed ?? 0) : "…"} />
        <Stat tone="bg-green" label="كسبت" value={ready ? games(ready.first.gamesWon ?? 0) : "…"}>
          <Trophy aria-hidden className="size-9 shrink-0 fill-yellow text-navy" />
        </Stat>
      </ul>

      <section aria-labelledby="profile-title" className="card-sa7 space-y-4 p-5 sm:p-6">
        <h2 id="profile-title" className="font-heading text-3xl">بياناتك</h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <ProfileAvatar avatarKey={player.avatarKey ?? null} className="size-14 shrink-0" />
            <p className="truncate font-heading text-2xl" title={player.displayName}><bdi>{player.displayName}</bdi></p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="dark" size="sm"><Link href="/settings">عدّل بياناتك</Link></Button>
            {mode === "phone" && <SignOut />}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="games-title" className="space-y-4 rounded-card border-4 border-cyan bg-navy p-4 text-cream shadow-card sm:p-6">
          {room && (
            <div className="space-y-3">
              <h2 className="font-heading text-3xl">كمّل من مكان ما وقفت</h2>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border-[3px] border-cream/30 bg-cream/10 p-4">
                <p className="font-extrabold">{room.focus === "game" ? "عندك لعبة شغّالة" : room.focus === "result" ? "لعبتك خلصت، النتيجة مستنياك" : "عندك غرفة مفتوحة"}</p>
                <Button asChild size="sm"><Link href={`/room/${room.roomId}`}>{room.focus === "game" ? "كمّل اللعبة" : "كمّل الغرفة"}</Link></Button>
              </div>
            </div>
          )}
          <h2 id="games-title" className="font-heading text-3xl">آخر ألعاب</h2>
          {history.status === "loading" && <p role="status">بنحمّل ألعابك…</p>}
          {history.status === "error" && (
            <div className="space-y-3">
              <ErrorBanner>مقدرناش نحمّل ألعابك. {history.message}</ErrorBanner>
              <Button variant="yellow" size="sm" onClick={() => { setHistory({ status: "loading" }); setAttempt((n) => n + 1); }}>جرّب تاني</Button>
            </div>
          )}
          {ready && ready.games.length === 0 && <p className="font-semibold">لسه ملعبتش. ابدأ أول لعبة من الرئيسية!</p>}
          {ready && ready.games.length > 0 && (
            <ol className="space-y-3">
              {ready.games.map((game) => <GameRow key={game.gameId} game={game} current={room?.currentGameId === game.gameId} />)}
            </ol>
          )}
          {ready?.nextCursor && (
            <div className="space-y-2">
              {ready.more === "error" && <ErrorBanner>مقدرناش نحمّل ألعاب أكتر.</ErrorBanner>}
              <Button variant="outline" size="sm" className="bg-cream" disabled={ready.more === "loading"} onClick={loadMore}>
                {ready.more === "loading" ? "ثانية…" : "ألعاب أقدم"}
              </Button>
            </div>
          )}
        </section>

        <section aria-labelledby="packs-title" className="card-sa7 space-y-4 p-4 sm:p-6">
          <h2 id="packs-title" className="font-heading text-3xl">الباقات اللي لعبتها</h2>
          <p className="rounded-pill border-2 border-green bg-green/10 px-3 py-1.5 text-sm font-bold">بنفتكر كل باقة لعبتها، عشان الأسئلة متتكررش عليك تاني.</p>
          {catalog.status === "error" ? (
            <div className="space-y-3">
              <ErrorBanner>مقدرناش نحمّل الباقات.</ErrorBanner>
              <Button variant="dark" size="sm" onClick={retryCatalog}>جرّب تاني</Button>
            </div>
          ) : !ready || !categories ? (
            history.status === "error" ? <p className="font-semibold">هتظهر هنا لما ألعابك تحمّل.</p> : <p role="status">ثانية…</p>
          ) : (ready.first.packs ?? []).length === 0 ? (
            <p className="font-semibold">لما تخلّص باقة هتظهر هنا.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {(ready.first.packs ?? []).flatMap(({ categoryId, packsPlayed }, index) => {
                const category = categories.get(categoryId);
                return category ? [<PackProgress key={categoryId} category={category} played={packsPlayed} tone={index} />] : [];
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** Egyptian Arabic counting: لعبة، لعبتين، ٣ ألعاب، ١١ لعبة. */
function games(n: number) {
  if (n === 0) return "ولا لعبة";
  if (n === 1) return "لعبة واحدة";
  if (n === 2) return "لعبتين";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "ألعاب" : "لعبة"}`;
}

function Stat({ tone, label, value, children }: { tone: string; label: string; value: string; children?: React.ReactNode }) {
  return (
    <li className={cn("flex items-center justify-between gap-3 rounded-card border-4 border-navy p-4 text-navy shadow-chip", tone)}>
      <div className="min-w-0">
        <p className="text-sm font-extrabold">{label}</p>
        <p className="font-heading text-4xl leading-tight">{value}</p>
      </div>
      {children}
    </li>
  );
}

const OUTCOME = { won: ["كسبت", "bg-green text-navy"], lost: ["خسرت", "bg-red text-navy"], tie: ["تعادل", "bg-cream text-navy"] } as const;

function GameRow({ game, current }: { game: AccountGame; current: boolean }) {
  const outcome = game.outcome ? OUTCOME[game.outcome] : null;
  return (
    <li className="rounded-panel border-[3px] border-cream/30 bg-cream/10 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        {game.teams.map((team, index) => (
          <div key={team.number} className={cn("min-w-0 rounded-lg border-2 border-navy p-2 text-navy", team.number === 1 ? "bg-cyan" : "bg-yellow", index === 1 && "col-start-3 row-start-1")}>
            <p className="truncate font-poster text-lg leading-normal" title={team.name}>
              <bdi>{team.name}</bdi>
              {game.teamNumber === team.number && <span className="ms-1 align-middle text-xs font-sans font-extrabold">(فريقك)</span>}
            </p>
            <p className="font-heading text-2xl tabular-nums">{formatScore(team.score)}</p>
          </div>
        ))}
        <span aria-hidden className="col-start-2 row-start-1 font-heading text-xl">ضد</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <time dateTime={game.startedAt} className="font-semibold text-cream/80">{dateFormat.format(new Date(game.startedAt))}</time>
        {game.status === "active" ? (
          current ? <Button asChild size="sm"><Link href={`/room/${game.roomId}`}>كمّل اللعبة</Link></Button> : <span className="font-bold">شغّالة</span>
        ) : outcome ? (
          <span className={cn("rounded-pill border-2 border-navy px-3 py-0.5 font-extrabold", outcome[1])}>{outcome[0]}</span>
        ) : null}
      </div>
    </li>
  );
}

function PackProgress({ category, played, tone }: { category: Category; played: number; tone: number }) {
  const total = Math.max(category.publishedPackCount, played);
  const done = played >= category.publishedPackCount && category.publishedPackCount > 0;
  return (
    <li className="min-w-0 space-y-1.5 text-center">
      <div className="relative">
        <Cover src={category.coverUrl} name={category.name} tone={tone} colorFrame sizes="(min-width: 1024px) 140px, 30vw" />
        {done && <span className="absolute -end-1 top-3 rotate-6 rounded-sm border-2 border-navy bg-red px-1.5 text-xs font-extrabold text-navy">خلصت الباقات</span>}
      </div>
      <div aria-hidden className="flex justify-center gap-1">
        {Array.from({ length: Math.min(total, 8) }, (_, i) => (
          <span key={i} className={cn("h-2 w-5 rounded-pill border border-navy", i < played ? "bg-green" : "bg-cream")} />
        ))}
      </div>
      <p className="text-xs font-bold">لعبت {formatNumber(played)} من {packsPhrase(total)}</p>
    </li>
  );
}
