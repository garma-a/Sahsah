"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import JoinShell from "@/components/join/join-shell";
import { teamTone } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import Input from "@/components/ui/input";
import ErrorBanner from "@/components/ui/error-banner";
import { ApiError } from "@/lib/api/client";
import { joinRoom, previewInvitation } from "@/lib/api/endpoints";
import { asApiError, messageOf, requireField } from "@/lib/api/errors";
import type { InvitationPreview, TeamNumber } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { newOperationId, newSecret } from "@/lib/ids";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { cn } from "@/lib/utils";

type Preview = { status: "loading" } | { status: "error"; error: ApiError } | { status: "ready"; preview: InvitationPreview };

/** /join/<code>: no account, just a name and a team. The seat proof stays in this browser. */
export default function JoinView({ code }: { code: string }) {
  const router = useRouter();
  const identity = useIdentityApi();
  const hydrated = useIdentity((s) => s.hydrated);
  const savedName = useIdentity((s) => s.guestName);
  const pendingJoin = useIdentity((s) => s.pendingJoin);
  const guestSeats = useIdentity((s) => s.guestSeats);
  const ids = { name: useId(), error: useId() };
  const [preview, setPreview] = useState<Preview>({ status: "loading" });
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
  }, [code]);

  // A seat already held for this code goes straight to its room instead of joining twice.
  const heldRoomId = Object.entries(guestSeats).find(([, seat]) => seat.code === code)?.[0];
  useEffect(() => {
    if (hydrated && heldRoomId) router.replace(`/room/${heldRoomId}`);
  }, [hydrated, heldRoomId, router]);

  // A join that was sent but never answered is retried with its own name and team, so the key and secret match.
  const retry = pendingJoin?.code === code ? pendingJoin : null;
  const shownName = name ?? retry?.displayName ?? savedName;
  const shownTeam = team ?? retry?.teamNumber ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const displayName = shownName.trim();
    if (!displayName || shownTeam === null) {
      setProblem(!displayName ? "اكتب اسمك الأول." : "اختار فريقك.");
      return;
    }
    setBusy(true);
    setProblem(null);
    // Key and secret are saved before sending: if the answer is lost, the retry recovers the same seat.
    let pending = identity.getState().pendingJoin;
    if (!pending || pending.code !== code || pending.displayName !== displayName || pending.teamNumber !== shownTeam) {
      pending = { code, operationId: newOperationId(), secret: newSecret(), displayName, teamNumber: shownTeam };
      identity.getState().setPendingJoin(pending);
    }
    try {
      const receipt = await joinRoom(code, pending.operationId, {
        displayName,
        teamNumber: shownTeam,
        reconnectSecret: pending.secret,
      });
      identity.getState().setGuestSeat(receipt.roomId, { code, membershipId: requireField(receipt.membershipId), secret: pending.secret, displayName });
      identity.getState().setPendingJoin(null);
      router.replace(`/room/${receipt.roomId}`);
    } catch (cause) {
      setProblem(messageOf(cause));
      setBusy(false);
    }
  }

  if (preview.status === "loading" || !hydrated || heldRoomId) {
    return (
      <JoinShell>
        <p role="status" className="py-10 text-center font-heading text-3xl">
          بندوّر على الغرفة…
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
    const text = room.admission === "paused" ? "السيرفر مش بيستقبل لاعبين جداد دلوقتي. جرّب تاني كمان شوية." : room.availableSeats === 0 ? "الغرفة اتملت. بتاخد ٥ لاعبين غير المضيف." : "الغرفة دي مش بتستقبل لاعبين دلوقتي.";
    return (
      <JoinShell>
        <div role="alert" className="space-y-4 text-center">
          <h1 className="font-heading text-4xl">مش هينفع تدخل</h1>
          <p className="text-lg font-medium">{text}</p>
          <Button asChild variant="outline">
            <Link href="/join">كود تاني</Link>
          </Button>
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
            في {formatDigits(room.availableSeats)} أماكن فاضية.
          </p>
        </div>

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
                    "flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border-4 border-navy px-2 py-3 font-heading text-2xl leading-tight transition-[transform,box-shadow]",
                    teamTone(option.number).fill,
                    selected ? "-translate-y-1 shadow-[0_8px_0_var(--color-navy)]" : "opacity-85 shadow-[0_4px_0_var(--color-navy)]",
                  )}
                >
                  <span className="max-w-full truncate">{option.name}</span>
                  <span className="flex items-center gap-1 font-sans text-sm font-bold">
                    {selected ? (
                      <>
                        <Check className="size-4" aria-hidden strokeWidth={3} /> اخترت
                      </>
                    ) : (
                      "اضغط للاختيار"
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
    </JoinShell>
  );
}

/** Problems that are about the code itself, as opposed to the network or the server. */
function codeProblem(code: string): boolean {
  return ["INVALID_INVITATION", "INVITATION_EXPIRED", "INVITATION_UNAVAILABLE", "NOT_FOUND", "ROOM_CLOSED", "ROOM_EXPIRED"].includes(code);
}
