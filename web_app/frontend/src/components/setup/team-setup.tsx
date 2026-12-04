"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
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
import { createRoom, firstFreshPack, hasPlayablePack } from "@/lib/api/endpoints";
import { messageOf, requireField } from "@/lib/api/errors";
import { isIdentityRejected } from "@/lib/api/problems";
import type { Selection } from "@/lib/api/types";
import { accountAuth, playerIdentity, usePlayerIdentity } from "@/lib/player-identity";
import { currentPath, signInHref } from "@/lib/safe-link";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { formatDigits } from "@/lib/format";
import { newOperationId, newSecret } from "@/lib/ids";
import { useCategories } from "@/lib/use-categories";
import { useDraft, useDraftApi, useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { BOARD_SIZE } from "@/stores/draft-store";

type Problem =
  | { kind: "message"; text: string }
  | { kind: "open-room"; roomId: string }
  /** `played`: every pack was played before by this host. `empty`: the category has no playable pack at all. */
  | { kind: "no-pack"; played: string[]; empty: string[] };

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
      // The host only picks categories: each one plays its first pack this host has not played before.
      const packs = await Promise.all(selected.map((categoryId) => firstFreshPack(categoryId, auth)));
      const missing = selected.filter((_, i) => !packs[i]);
      if (missing.length) {
        // No fresh pack means either all were played, or there is no playable pack: ask which, so the text is true.
        const playable = await Promise.all(missing.map((categoryId) => hasPlayablePack(categoryId, auth)));
        setProblem({
          kind: "no-pack",
          played: missing.filter((_, i) => playable[i]),
          empty: missing.filter((_, i) => !playable[i]),
        });
        return;
      }
      const selections: Omit<Selection, "repeatConsentBasis">[] = selected.map((categoryId, i) => ({
        boardPosition: i + 1,
        categoryId,
        packId: packs[i]!.id,
        observedRevision: packs[i]!.contentRevision,
      }));
      // Save the intent (key and secret) before sending, so a refresh retries exactly the same creation.
      const signature = JSON.stringify([names, selections.map((s) => [s.packId, s.observedRevision])]);
      let pending = draft.getState().pendingCreate;
      if (!pending || pending.signature !== signature) {
        pending = { operationId: newOperationId(), controlSecret: newSecret(), signature };
        draft.getState().setPendingCreate(pending);
      }
      const receipt = await createRoom(auth, pending.operationId, {
        teamOneName: names[0],
        teamTwoName: names[1],
        hostTeamNumber: null,
        selections,
        proposedControlSecret: pending.controlSecret,
      });
      identity.getState().setHostRoom(receipt.roomId, {
        controlSecret: pending.controlSecret,
        generation: requireField(receipt.controllerGeneration),
      });
      draft.getState().clear();
      router.replace(`/room/${receipt.roomId}`);
    } catch (cause) {
      if (cause instanceof ApiError) {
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
          <p className="mx-auto mt-3 w-fit max-w-full rounded-pill bg-cream px-3 text-sm font-bold short:m-0">أهلًا {host.displayName}. الغرفة بتتفتح بعد الخطوة دي.</p>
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
              <label htmlFor={index === 0 ? ids.one : ids.two} className="mb-2 block font-heading text-3xl leading-tight short:mb-1 short:text-lg">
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
            <h2 id="picked" className="font-heading text-3xl short:text-xl">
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

        {problem && <ProblemNotice problem={problem} byId={byId} onDropMissing={dropMissing} />}

        <div className="flex justify-center pb-3 short:pb-2">
          <Button type="submit" size="xl" disabled={busy} className="short:h-12 short:border-4 short:px-7 short:text-xl short:shadow-cta-sm">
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
}: {
  problem: Problem;
  byId: Map<string, { category: { name: string } }>;
  onDropMissing: (ids: string[]) => void;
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
    const names = (ids: string[]) => ids.map((id) => byId.get(id)?.category.name ?? "فئة").join("، ");
    return (
      <div role="alert" className="space-y-3 rounded-panel border-[3px] border-navy bg-yellow p-4 shadow-chip short:space-y-1 short:p-2">
        {problem.played.length > 0 && (
          <div>
            <p className="font-heading text-2xl">مفيش أسئلة جديدة في: {names(problem.played)}</p>
            <p className="mt-1 font-medium">إنت لعبت كل الأسئلة المتاحة فيها.</p>
          </div>
        )}
        {problem.empty.length > 0 && (
          <div>
            <p className="font-heading text-2xl">مفيش أسئلة جاهزة في: {names(problem.empty)}</p>
            <p className="mt-1 font-medium">الفئة دي لسه مش جاهزة للعب.</p>
          </div>
        )}
        <p className="font-medium">اختار فئة تانية بدالها.</p>
        <Button variant="dark" size="sm" onClick={() => onDropMissing([...problem.played, ...problem.empty])}>
          اختار فئة تانية
        </Button>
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
