"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import JoinShell from "@/components/join/join-shell";
import { teamTone } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import Input from "@/components/ui/input";
import ErrorBanner from "@/components/ui/error-banner";
import { ApiError } from "@/lib/api/client";
import { joinRoom, previewInvitation } from "@/lib/api/endpoints";
import { asApiError, messageOf, requireField } from "@/lib/api/errors";
import { joinAwaitingLobbyMessage } from "@/lib/api/problems";
import type { InvitationPreview, TeamNumber } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { accountAuth } from "@/lib/player-identity";
import { signInHref } from "@/lib/safe-link";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { newOperationId, newSecret } from "@/lib/ids";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { cn } from "@/lib/utils";

type Preview = { status: "loading" } | { status: "error"; error: ApiError } | { status: "ready"; preview: InvitationPreview };

/** Join with an account or with a guest seat proof kept in this browser. */
export default function JoinView({ code }: { code: string }) {
  const router = useRouter();
  const identity = useIdentityApi();
  const hydrated = useIdentity((s) => s.hydrated);
  const site = useSiteSettingsState();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;
  const accountReady = useIdentity((s) => s.accountReady);
  const identityReady = hydrated && (mode === "preview" || (mode === "phone" && accountReady));
  const account = useIdentity((s) => mode === "phone" ? s.account : null);
  const accountId = account?.accountId;
  const submitting = useRef(false);
  const savedName = useIdentity((s) => s.guestName);
  const pendingJoin = useIdentity((s) => s.pendingJoin);
  const guestSeats = useIdentity((s) => s.guestSeats);
  const ids = { name: useId(), error: useId() };
  const [preview, setPreview] = useState<Preview>({ status: "loading" });
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [name, setName] = useState<string | null>(null);
  const [team, setTeam] = useState<TeamNumber | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    previewInvitation(code, controller.signal)
      .then((result) => setPreview({ status: "ready", preview: result }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPreview({ status: "error", error: asApiError(error) });
      });
    return () => controller.abort();
  }, [code, previewAttempt]);

  // Resolve sign-in first. The saved code finds the room, and RoomView resolves ownership before using a seat.
  const heldRoomId = Object.entries(guestSeats).find(([, seat]) => seat.code === code && (!seat.accountId || seat.accountId === accountId))?.[0];
  useEffect(() => {
    if (identityReady && heldRoomId) router.replace(`/room/${heldRoomId}`);
  }, [identityReady, heldRoomId, router]);

  // A join that was sent but never answered is retried with its own name and team, so the key and secret match.
  const retry = pendingJoin?.code === code && pendingJoin.accountId === accountId ? pendingJoin : null;
  const shownName = account?.displayName ?? name ?? retry?.displayName ?? savedName;
  const suggestedTeam = preview.status === "ready" && preview.preview.gameInProgress
    ? preview.preview.suggestedTeamNumber
    : undefined;
  const shownTeam = team ?? retry?.teamNumber ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const displayName = shownName.trim();
    if (!displayName || shownTeam === null) {
      setProblem(!displayName ? "اكتب اسمك الأول." : "اختار فريقك.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setProblem(null);
    // Save the key and any guest proof before sending, so a retry recovers the same seat.
    let pending = identity.getState().pendingJoin;
    if (!pending || pending.code !== code || pending.displayName !== displayName || pending.teamNumber !== shownTeam || pending.accountId !== accountId) {
      pending = {
        code, operationId: newOperationId(), displayName, teamNumber: shownTeam,
        ...(accountId ? { accountId } : { secret: newSecret() }),
      };
      identity.getState().setPendingJoin(pending);
    }
    try {
      const fields = { displayName, teamNumber: shownTeam };
      const receipt = account
        ? await joinRoom(code, pending.operationId, { identity: "account", ...fields }, accountAuth(account))
        : await joinRoom(code, pending.operationId, { identity: "anonymous", ...fields, reconnectSecret: requireField(pending.secret) });
      identity.getState().setGuestSeat(receipt.roomId, {
        code, membershipId: requireField(receipt.membershipId), displayName,
        ...(accountId ? { accountId } : { secret: requireField(pending.secret) }),
      });
      identity.getState().setPendingJoin(null);
      router.replace(`/room/${receipt.roomId}`);
    } catch (cause) {
      const error = asApiError(cause);
      setProblem(error.code === "LOBBY_NOT_OPEN" ? joinAwaitingLobbyMessage : messageOf(cause));
      setBusy(false);
      submitting.current = false;
    }
  }

  if (hydrated && site.status === "error") {
    return (
      <JoinShell>
        <div className="space-y-4 text-center">
          <ErrorBanner>مقدرناش نحمّل إعدادات تسجيل الدخول.</ErrorBanner>
          <Button onClick={loadSiteSettings}>جرّب تاني</Button>
        </div>
      </JoinShell>
    );
  }

  if (preview.status === "loading" || !identityReady || heldRoomId) {
    return (
      <JoinShell>
        <p role="status" className="py-10 text-center font-heading text-3xl">
          {preview.status === "loading" ? "بندوّر على الغرفة…" : "ثانية…"}
        </p>
      </JoinShell>
    );
  }

  if (preview.status === "error") {
    return (
      <JoinShell>
        <div role="alert" className="space-y-4 text-center">
          <h1 className="font-heading text-4xl">{codeProblem(preview.error.code) ? "الكود مش شغال" : "مقدرناش نفتح الغرفة"}</h1>
          <p className="text-lg font-medium">{preview.error.message}</p>
          <Button asChild>
            <Link href="/join">جرّب كود تاني</Link>
          </Button>
        </div>
      </JoinShell>
    );
  }

  const { preview: room } = preview;
  if (!room.joinable) {
    const text = room.awaitingLobby
      ? joinAwaitingLobbyMessage
      : room.admission === "paused"
        ? "السيرفر مش بيستقبل لاعبين جداد دلوقتي. جرّب تاني كمان شوية."
        : room.availableSeats === 0
          ? "الغرفة اتملت. بتاخد ٥ لاعبين غير المضيف."
          : "الغرفة دي مش بتستقبل لاعبين دلوقتي.";
    return (
      <JoinShell>
        <div role="alert" className="space-y-4 text-center">
          <h1 className="font-heading text-4xl">مش هينفع تدخل</h1>
          <p className="text-lg font-medium">{text}</p>
          {room.awaitingLobby && (
            <Button onClick={() => {
              setPreview({ status: "loading" });
              setPreviewAttempt((attempt) => attempt + 1);
            }}>
              جرّب تاني
            </Button>
          )}
          <div>
            <Button asChild variant="outline">
              <Link href="/join">كود تاني</Link>
            </Button>
          </div>
        </div>
      </JoinShell>
    );
  }

  const teams = [
    { number: 1 as const, name: room.teamOneName },
    { number: 2 as const, name: room.teamTwoName },
  ];

  return (
    <JoinShell>
      <form onSubmit={submit} noValidate className="space-y-6" aria-describedby={problem ? ids.error : undefined}>
        <div className="text-center">
          <h1 className="font-heading text-4xl leading-tight">ادخل اللعبة</h1>
          <p className="mt-1 text-base font-medium text-navy">
            {room.gameInProgress ? "اللعبة شغالة، هتدخل على طول" : `في ${formatDigits(room.availableSeats)} أماكن فاضية.`}
          </p>
        </div>

        {account ? (
          <p className="text-center font-bold">هتدخل باسم <bdi>{account.displayName}</bdi></p>
        ) : (
          <div className="space-y-2">
            <label htmlFor={ids.name} className="block text-lg font-extrabold">
              اسمك
            </label>
            <Input
              id={ids.name}
              value={shownName}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              autoComplete="nickname"
              placeholder="الاسم اللي هيظهر لصحابك"
              aria-invalid={problem && !shownName.trim() ? true : undefined}
            />
          </div>
        )}

        <fieldset className="space-y-3">
          <legend className="mb-1 text-lg font-extrabold">اختار فريقك</legend>
          <div className="grid grid-cols-2 gap-3">
            {teams.map((option) => {
              const selected = shownTeam === option.number;
              return (
                <button
                  key={option.number}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTeam(option.number)}
                  className={cn(
                    "flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border-4 border-navy px-2 py-3 font-heading text-xl leading-tight transition-[transform,box-shadow] sm:text-2xl",
                    teamTone(option.number).fill,
                    selected ? "-translate-y-1 shadow-[0_8px_0_var(--color-navy)]" : "opacity-85 shadow-[0_4px_0_var(--color-navy)]",
                  )}
                >
                  <span className="max-w-full text-balance [overflow-wrap:anywhere]">{option.name}</span>
                  <span className="flex items-center gap-1 font-sans text-sm font-bold">
                    {selected ? (
                      <>
                        <Check className="size-4" aria-hidden strokeWidth={3} /> اخترت
                      </>
                    ) : (
                      suggestedTeam === option.number ? "الفريق الأقل عددًا" : "اضغط للاختيار"
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {problem && (
          <ErrorBanner id={ids.error}>{problem}</ErrorBanner>
        )}

        <Button type="submit" size="xl" className="w-full rounded-[24px] px-2" disabled={busy}>
          {busy ? "ثانية…" : "ادخل اللعبة"}
        </Button>
      </form>
      {mode === "phone" && !account && (
        <div className="mt-6 space-y-3 text-center">
          <div className="flex items-center gap-3 font-extrabold before:h-px before:flex-1 before:bg-navy after:h-px after:flex-1 after:bg-navy">أو</div>
          <p className="font-semibold">سجّل دخولك عشان نفتكر الباقات اللي لعبتها، ومتتكررش عليك تاني</p>
          <Button asChild variant="outline" size="sm">
            <Link href={signInHref(`/join/${code}`)}>سجّل دخول</Link>
          </Button>
        </div>
      )}
    </JoinShell>
  );
}

/** Problems that are about the code itself, as opposed to the network or the server. */
function codeProblem(code: string): boolean {
  return ["INVALID_INVITATION", "INVITATION_EXPIRED", "INVITATION_UNAVAILABLE", "NOT_FOUND", "ROOM_CLOSED", "ROOM_EXPIRED"].includes(code);
}
