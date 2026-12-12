"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import ProfileAvatar from "@/components/brand/profile-avatar";
import Cover from "@/components/brand/cover";
import Backdrop from "@/components/brand/backdrop";
import Bulbs from "@/components/brand/bulbs";
import Logo from "@/components/brand/logo";
import { toneAt } from "@/components/brand/tones";
import SessionForm from "@/components/setup/session-form";
import Button from "@/components/ui/button";
import FitBox from "@/components/ui/fit-box";
import RotateNotice from "@/components/ui/rotate-notice";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import StatusCard from "@/components/ui/status-card";
import { ApiError } from "@/lib/api/client";
import { createRoom, firstPack } from "@/lib/api/endpoints";
import { messageOf, requireField } from "@/lib/api/errors";
import { isIdentityRejected } from "@/lib/api/problems";
import type { Pack, Selection } from "@/lib/api/types";
import { accountAuth, playerIdentity, usePlayerIdentity } from "@/lib/player-identity";
import { currentPath, signInHref } from "@/lib/safe-link";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { formatDigits } from "@/lib/format";
import { newSecret } from "@/lib/ids";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { useCategories } from "@/lib/use-categories";
import { useDraft, useDraftApi, useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { BOARD_SIZE } from "@/stores/draft-store";

type Problem =
  | { kind: "message"; text: string }
  | { kind: "open-room"; roomId: string }
  | { kind: "no-pack"; repeats: Pack[]; empty: string[] };

export default function TeamSetup() {
  const router = useRouter();
  const identity = useIdentityApi();
  const draft = useDraftApi();
  const { state } = useCategories();
  const identityReady = useIdentity((s) => s.hydrated);
  const draftReady = useDraft((s) => s.hydrated);
  const hydrated = identityReady && draftReady;
  const host = usePlayerIdentity();
  const site = useSiteSettingsState();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;
  const accountReady = useIdentity((s) => s.accountReady);

  useEffect(() => {
    if (mode === "phone" && hydrated && accountReady && !host) router.replace(signInHref(currentPath()));
  }, [mode, hydrated, accountReady, host, router]);
  const selected = useDraft((s) => s.selected);
  const teamNames = useDraft((s) => s.teamNames);
  const ids = { one: useId(), two: useId() };
  const intents = useIntentKeys();
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const byId = useMemo(
    () => new Map((state.status === "ready" ? state.categories : []).map((c, i) => [c.id, { category: c, index: i }])),
    [state],
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const names: [string, string] = [teamNames[0].trim(), teamNames[1].trim()];
    if (!names[0] || !names[1]) {
      setProblem({ kind: "message", text: "اكتب اسم لكل فريق." });
      return;
    }
    if (names[0] === names[1]) {
      setProblem({ kind: "message", text: "الفريقين لازم يكون ليهم اسمين مختلفين." });
      return;
    }
    const current = playerIdentity(identity.getState(), mode);
    if (!current) return;
    const auth = accountAuth(current);
    setBusy(true);
    setProblem(null);
    try {
      const signature = JSON.stringify([current.accountId, names, selected]);
      const saved = draft.getState().pendingCreate;
      let pending = saved?.signature === signature && saved.selections ? saved : null;
      if (!pending) {
        const checked = await Promise.all(selected.map(async (id) =>
          await firstPack(id, auth, { freshOnly: true }) ?? await firstPack(id, auth)));
        const empty = selected.filter((_, i) => !checked[i]);
        const repeats = checked.filter((pack): pack is Pack => !!pack?.repeatRequired &&
          accepted[pack.categoryId] !== pack.eligibilityBasis);
        if (empty.length || repeats.length) {
          setProblem({ kind: "no-pack", repeats, empty });
          return;
        }
        const selections: Selection[] = checked.map((pack, i) => ({
          boardPosition: i + 1,
          categoryId: pack!.categoryId,
          packId: pack!.id,
          observedRevision: pack!.contentRevision,
          ...(pack!.repeatRequired ? { repeatConsentBasis: requireField(pack!.eligibilityBasis) } : {}),
        }));
        pending = { operationId: intents.key(signature), controlSecret: newSecret(), signature, selections };
        draft.getState().setPendingCreate(pending);
      }
      const receipt = await createRoom(auth, pending.operationId, {
        teamOneName: names[0],
        teamTwoName: names[1],
        hostTeamNumber: null,
        selections: requireField(pending.selections),
        proposedControlSecret: pending.controlSecret,
      });
      identity.getState().setHostRoom(receipt.roomId, {
        controlSecret: pending.controlSecret,
        generation: requireField(receipt.controllerGeneration),
        accountId: current.accountId,
      });
      draft.getState().clear();
      router.replace(`/room/${receipt.roomId}`);
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status >= 400 && cause.status < 500 && cause.status !== 429) {
          const pending = draft.getState().pendingCreate;
          if (pending) intents.done(pending.signature);
          draft.getState().setPendingCreate(null);
        }
        if (mode === "preview" && isIdentityRejected(cause.code) && cause.status === 401) identity.getState().setHost(null);
        else if (cause.code === "ROOM_ALREADY_OPEN" && cause.body?.existingRoomId)
          setProblem({ kind: "open-room", roomId: cause.body.existingRoomId });
        else setProblem({ kind: "message", text: cause.message });
      } else setProblem({ kind: "message", text: messageOf(cause) });
    } finally {
      setBusy(false);
    }
  }

  function dropMissing(categoryIds: string[]) {
    for (const id of categoryIds) draft.getState().removeCategory(id);
    router.push("/");
  }

  if (site.status === "error") {
    return <Shell><StatusCard title="مقدرناش نحمّل إعدادات تسجيل الدخول">
      <Button onClick={loadSiteSettings}>جرّب تاني</Button>
    </StatusCard></Shell>;
  }

  if (!hydrated || !mode || (mode === "phone" && (!accountReady || !host))) return <Shell><p role="status" className="py-24 text-center font-heading text-3xl">ثانية…</p></Shell>;

  if (selected.length !== BOARD_SIZE) {
    return (
      <Shell>
        <StatusCard className="short:max-w-none short:p-3" title={`لسه محتاج ${formatDigits(BOARD_SIZE)} فئات`} text={`إنت مختار ${formatDigits(selected.length)}. ارجع واختار الباقي.`}>
          <Button asChild>
            <Link href="/">اختار الفئات</Link>
          </Button>
        </StatusCard>
      </Shell>
    );
  }

  if (!host) {
    return (
      <Shell>
        <div className="card-sa7 mx-auto w-full max-w-md p-6 sm:p-8 short:max-w-none short:p-3 short:[&_form]:grid short:[&_form]:grid-cols-2 short:[&_form]:items-start short:[&_form]:gap-3 short:[&_form]:space-y-0 short:[&_form>:nth-child(n+3)]:col-span-2">
          <h1 className="mb-1 text-center font-heading text-4xl">قبل ما نبدأ</h1>
          <p className="mb-6 text-center font-medium">ادخل الكود السري واسمك عشان نفتح الغرفة.</p>
          <SessionForm onDone={() => undefined} defaultName="" />
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <form onSubmit={submit} className="flex flex-col gap-5 short:gap-1.5" noValidate>
        <div className="text-center short:flex short:flex-wrap short:items-center short:justify-center short:gap-x-3 short:gap-y-1">
          <h1 className="inline-block rounded-panel bg-navy px-7 py-1 font-heading text-5xl leading-tight text-cream shadow-[0_5px_0_var(--color-red)] short:text-xl">سمّوا الفريقين</h1>
          <p className="mx-auto mt-3 flex w-fit max-w-full items-center gap-2 rounded-pill bg-cream px-3 text-sm font-bold short:m-0"><ProfileAvatar avatarKey={host.avatarKey} className="size-8" />أهلًا {host.displayName}. الغرفة بتتفتح بعد الخطوة دي.</p>
        </div>

        <div className="relative grid grid-cols-2 gap-24 short:gap-16">
          <div aria-hidden className="absolute inset-y-0 left-1/2 z-10 my-auto grid size-[5.5rem] -translate-x-1/2 place-items-center rounded-full border-[3px] border-navy bg-red-dark shadow-chip [--lamp-radius:2.125rem] short:size-14 short:[--lamp-radius:1.25rem]">
            <span className="grid size-[58%] place-items-center rounded-full border-[3px] border-navy bg-red font-sans text-2xl leading-none font-extrabold text-cream short:text-base">ضد</span>
            {Array.from({ length: 8 }, (_, index) => (
              <span
                key={index}
                className="lamp absolute inset-0 m-auto size-3.5 border short:size-2.5"
                style={{
                  transform: `rotate(${index * 45}deg) translateY(calc(var(--lamp-radius) * -1))`,
                  "--lamp-delay": `${index % 2 ? 0.6 : 0}s`,
                } as React.CSSProperties}
              />
            ))}
          </div>
          {([0, 1] as const).map((index) => (
            <div
              key={index}
              className={`rounded-card border-4 border-navy px-5 py-3 shadow-chip short:rounded-panel short:px-3 short:py-1 ${index === 0 ? "bg-cyan" : "bg-yellow"}`}
            >
              <label htmlFor={index === 0 ? ids.one : ids.two} className="mb-2 block font-poster text-3xl leading-normal short:mb-1 short:text-lg">
                {index === 0 ? "الفريق الأول" : "الفريق التاني"}
              </label>
              <Input
                id={index === 0 ? ids.one : ids.two}
                value={teamNames[index]}
                maxLength={60}
                onChange={(event) => draft.getState().setTeamName(index, event.target.value)}
                autoComplete="off"
                className="short:h-12"
              />
            </div>
          ))}
        </div>

        <section aria-labelledby="picked" className="rounded-card border-4 border-cyan bg-navy px-6 pt-3 pb-4 text-cream ring-4 ring-navy short:grid short:grid-cols-[auto_minmax(0,1fr)] short:items-center short:gap-3 short:rounded-panel short:px-3 short:py-1">
          <div className="mb-3 flex items-center justify-between gap-4 short:mb-0 short:flex-col short:gap-1">
            <h2 id="picked" className="font-poster text-3xl leading-normal short:text-xl">
              فئات اللعبة
            </h2>
            <Button asChild variant="yellow" size="sm" className="short:h-12">
              <Link href="/">غيّر الفئات</Link>
            </Button>
          </div>
          <ol className="grid grid-cols-6 justify-items-center gap-3 short:gap-2">
            {selected.map((id, i) => {
              const entry = byId.get(id);
              const tone = toneAt(entry?.index ?? i);
              return (
                <li key={id} className="w-full min-w-0 max-w-[8.5rem] short:max-w-[min(4rem,13.5dvh)]">
                  <div className={`border-[3px] bg-cream ${tone.border.replace("border-logo-blue", "border-navy")}`}>
                    <Cover src={entry?.category.coverUrl} name={entry?.category.name ?? "فئة"} tone={entry?.index ?? i} sizes="(max-height: 560px) 64px, 136px" eager />
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {problem && <ProblemNotice problem={problem} byId={byId} onDropMissing={dropMissing}
          accepted={accepted} busy={busy}
          onAccept={(pack) => setAccepted((prior) => ({ ...prior, [pack.categoryId]: requireField(pack.eligibilityBasis) }))} />}

        <div className="flex justify-center pb-3 short:pb-2">
          <Button type="submit" size="xl" disabled={busy || (problem?.kind === "no-pack" && (problem.empty.length > 0 || problem.repeats.some((pack) => accepted[pack.categoryId] !== pack.eligibilityBasis)))} className="short:h-12 short:border-4 short:px-7 short:text-xl short:shadow-cta-sm">
            {busy ? "بنجهّز الغرفة…" : "افتح الغرفة"}
          </Button>
        </div>
      </form>
    </Shell>
  );
}

function ProblemNotice({
  problem,
  byId,
  onDropMissing,
  accepted, busy, onAccept,
}: {
  problem: Problem;
  byId: Map<string, { category: { name: string } }>;
  onDropMissing: (ids: string[]) => void;
  accepted: Record<string, string>;
  busy: boolean;
  onAccept: (pack: Pack) => void;
}) {
  if (problem.kind === "open-room") {
    return (
      <div role="alert" className="rounded-panel border-[3px] border-navy bg-yellow p-4 shadow-chip short:p-2">
        <p className="font-heading text-2xl">عندك غرفة مفتوحة بالفعل</p>
        <p className="mt-1 font-medium">كمّل فيها، أو اقفلها من جوّه وابدأ غرفة جديدة.</p>
        <Button asChild variant="dark" size="sm" className="mt-3">
          <Link href={`/room/${problem.roomId}`}>افتح غرفتك</Link>
        </Button>
      </div>
    );
  }
  if (problem.kind === "no-pack") {
    return (
      <div className="space-y-3 rounded-panel border-[3px] border-navy bg-yellow p-4 shadow-chip">
        {problem.repeats.map((pack) => (
          <div key={pack.categoryId} className="flex flex-wrap items-center gap-2">
            <p className="me-auto font-bold">{byId.get(pack.categoryId)?.category.name} · {accepted[pack.categoryId] === pack.eligibilityBasis
              ? "هتكمّل بأسئلة ممكن تكون شوفتها قبل كده."
              : "ممكن تكون شوفت أسئلة من الفئة دي قبل كده."}</p>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onDropMissing([pack.categoryId])}>غيّر الفئة</Button>
            {accepted[pack.categoryId] !== pack.eligibilityBasis && (
              <Button type="button" variant="dark" size="sm" disabled={busy} onClick={() => onAccept(pack)}>كمّل بيها</Button>
            )}
          </div>
        ))}
        {problem.empty.map((id) => (
          <div key={id} className="flex flex-wrap items-center gap-2">
            <p className="me-auto font-bold">مفيش أسئلة جاهزة في {byId.get(id)?.category.name ?? "الفئة دي"}.</p>
            <Button type="button" variant="dark" size="sm" onClick={() => onDropMissing([id])}>غيّر الفئة</Button>
          </div>
        ))}
      </div>
    );
  }
  return <ErrorBanner>{problem.text}</ErrorBanner>;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex h-dvh flex-col overflow-hidden bg-cream">
      <RotateNotice />
      <Backdrop page="setup" />
      <div className="mx-auto flex min-h-0 w-full max-w-[1280px] flex-1 flex-col px-5 py-3 short:max-w-none short:px-4 short:py-1.5">
        <div className="relative mb-4 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 overflow-hidden rounded-panel border-[3px] border-navy bg-red px-5 py-3 shadow-chip short:mb-1.5 short:py-0">
          <Bulbs className="absolute inset-x-0 top-0 h-2.5 [background-position:center] short:hidden" />
          <Button asChild variant="dark" size="sm" className="w-fit border-cream short:border-0">
            <Link href="/">رجوع للفئات</Link>
          </Button>
          <Link href="/" aria-label="صحصح، الصفحة الرئيسية" className="rounded-panel short:grid short:size-11 short:place-items-center">
            <Logo variant="retro" className="w-14 short:w-10" />
          </Link>
          <Bulbs className="absolute inset-x-0 bottom-0 h-2.5 [background-position:center] short:hidden" />
        </div>
        <FitBox innerClassName="px-2">
          <main className="my-auto py-2 short:py-0.5">{children}</main>
        </FitBox>
      </div>
    </div>
  );
}
