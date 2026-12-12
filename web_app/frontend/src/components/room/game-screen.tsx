"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toneAt } from "@/components/brand/tones";
import HostTools from "@/components/game/host-tools";
import type { QuestionAction } from "@/components/game/host-bar";
import QuestionScreen from "@/components/game/question-screen";
import ResultScreen from "@/components/game/result-screen";
import Board from "@/components/room/board";
import Scoreboard from "@/components/room/scoreboard";
import ErrorBanner from "@/components/ui/error-banner";
import type { Auth } from "@/lib/api/client";
import { executeCommand, returnToLobby } from "@/lib/api/endpoints";
import { isConflict, messageOf, requireField } from "@/lib/api/errors";
import type { AudioRef, BoardView, Category, GameCommand, QuestionView, TeamNumber } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import type { RoomChannel } from "@/lib/realtime/use-room-channel";
import { loadRoster } from "@/lib/roster";
import { playGameSound } from "@/lib/sound";
import { useIntentKeys } from "@/lib/use-intent-keys";

type CategoryIndex = ReadonlyMap<string, { category: Category; index: number }>;

type GameScreenProps = {
  channel: RoomChannel;
  roomId: string;
  auth: Auth;
  isHost: boolean;
  categories: CategoryIndex;
};

function boardStatus(pending: string | null, canOpen: boolean) {
  if (pending === "return_to_board") return "بنرجع للوحة… استنوا لحظة.";
  if (pending === "resolve_question") return "بنسجّل نتيجة السؤال…";
  if (pending === "end_game") return "بننهي اللعبة…";
  if (pending === "adjust_score") return "بنصحّح النتيجة…";
  if (pending?.includes(":")) return "بنفتح السؤال…";
  if (pending !== null) return "في أمر بيتنفّذ دلوقتي…";
  return canOpen ? "" : "المضيف هو اللي بيفتح الأسئلة.";
}

/** What the live game shows: the board, the open question or its answer, or the result. */
export default function GameScreen({ channel, roomId, auth, isHost, categories }: GameScreenProps) {
  const { snapshot, refresh } = channel;
  const intents = useIntentKeys();
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // `pending` reaches the buttons on the next render; two clicks in one tick would both see the old state, so
  // the guard is set immediately and synced before newly enabled buttons are painted.
  const inFlight = useRef(false);
  useLayoutEffect(() => {
    inFlight.current = pending !== null;
  }, [pending]);
  // The last board survives while a question is open: the question view names no category, the board does.
  const [lastBoard, setLastBoard] = useState<BoardView | null>(null);
  // Only for an API whose game views carry no team players: the roster this browser saw in the lobby.
  const [roster] = useState(() => loadRoster(roomId));
  const view = snapshot?.view;
  const boardVisible = view?.phase === "board";
  if (view?.phase === "board" && view !== lastBoard) setLastBoard(view);

  const hostView = isHost && view?.audience === "host";
  const suggestedPoints = view?.phase === "answer" ? view.suggestedPoints : 0;

  const gameId = snapshot && "gameId" in snapshot.source ? snapshot.source.gameId : null;
  const gameVersion = snapshot && "gameVersion" in snapshot.source ? snapshot.source.gameVersion : null;
  const roomVersion = snapshot?.source.roomVersion ?? null;

  // An accepted command stays "in flight" until a state at least as new as its receipt is on screen, so the
  // buttons never come back live against the screen the command has already replaced. A timeout is the fallback.
  const [awaiting, setAwaiting] = useState<string | null>(null);
  if (awaiting && gameVersion && BigInt(gameVersion) >= BigInt(awaiting)) {
    setAwaiting(null);
    setPending(null);
  }
  useEffect(() => {
    if (!awaiting) return;
    const timer = setTimeout(() => {
      setAwaiting(null);
      setPending(null);
      if (boardVisible) {
        setProblem("اللوحة لسه ما اتحدّثتش. استنى لحظة أو جرّب تاني.");
        refresh();
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [awaiting, boardVisible, refresh]);

  // A problem belongs to the screen it happened on: a new phase or question starts clean.
  const screenKey = !view ? null : view.phase === "question" || view.phase === "answer" ? `${view.phase}:${view.boardPosition}:${view.questionPosition}` : view.phase;
  const [problemScreen, setProblemScreen] = useState(screenKey);
  if (screenKey !== problemScreen) {
    setProblemScreen(screenKey);
    setProblem(null);
  }

  // Board and question are different pages: focus moves to the new page's heading so a screen reader and a
  // keyboard user start from the top of what replaced the screen. The reveal inside a question keeps focus.
  const page = view?.phase === "board" ? "board" : view?.phase === "result" ? "result" : view ? "question" : null;
  const previousPage = useRef(page);
  useEffect(() => {
    if (!page || previousPage.current === page) return;
    previousPage.current = page;
    document.getElementById(page === "board" ? "board-title" : page === "result" ? "result-title" : "question-title")?.focus({ preventScroll: true });
  }, [page]);

  /** Sends one command with its saved key. `error` is a message, or null when the command was accepted. */
  const send = useCallback(
    async (command: GameCommand): Promise<{ error: string | null; version: string | null }> => {
      if (!gameId) return { error: null, version: null };
      // The command names its game version, so the same click against the same state keeps the same key.
      const signature = JSON.stringify(command);
      try {
        const receipt = await executeCommand(gameId, auth, intents.key(signature), command);
        const version = command.name === "open_question" ? requireField(receipt.gameVersion) : receipt.gameVersion ?? null;
        intents.done(signature);
        refresh();
        if (hostView && command.name === "resolve_question" && receipt.effect === "changed") {
          const hasPoints = command.winningTeamNumber !== null && (command.awardedPoints ?? suggestedPoints) > 0;
          playGameSound(hasPoints ? "correct" : "nobody", `${gameId}:${command.boardPosition}:${command.questionPosition}:resolution`);
        }
        return { error: null, version };
      } catch (cause) {
        if (isConflict(cause) || command.name === "open_question") refresh();
        return { error: messageOf(cause), version: null };
      }
    },
    [gameId, auth, refresh, hostView, intents, suggestedPoints],
  );

  /** Marks the command in flight until its result shows; resolves to an error message, or null when accepted. */
  const track = useCallback(
    async (pendingKey: string, command: GameCommand): Promise<string | null> => {
      if (inFlight.current) return "في أمر بيتنفّذ دلوقتي. استنى لحظة.";
      inFlight.current = true;
      setPending(pendingKey);
      const { error, version } = await send(command);
      if (error !== null || version === null) {
        inFlight.current = false;
        setPending(null);
      } else setAwaiting(version);
      return error;
    },
    [send],
  );

  const run = useCallback(
    async (pendingKey: string, command: GameCommand) => {
      if (inFlight.current) return;
      setProblem(null);
      setProblem(await track(pendingKey, command));
    },
    [track],
  );

  const reportPlayback = useCallback(
    (media: AudioRef, playing: boolean, positionMs: number) => {
      if (!gameId || !gameVersion || auth.kind !== "host") return;
      channel.sendPlayback({ gameId, gameVersion, controllerGeneration: auth.generation, media, playing, positionMs });
    },
    [gameId, gameVersion, auth, channel],
  );

  if (!snapshot || !view || !gameVersion || !gameId || !roomVersion) return null;

  if (view.phase === "result") {
    const playAgain = async () => {
      const signature = `lobby:${roomVersion}`;
      setPending("lobby");
      setProblem(null);
      try {
        await returnToLobby(roomId, auth, intents.key(signature), roomVersion);
        intents.done(signature);
        channel.refresh();
      } catch (cause) {
        setProblem(messageOf(cause));
        if (isConflict(cause)) channel.refresh();
      } finally {
        setPending(null);
      }
    };
    return <ResultScreen view={view} catalog={categories} roster={roster} isHost={hostView} busy={pending !== null} error={problem} onPlayAgain={playAgain} />;
  }

  const scoreboard = (teams: BoardView["teams"]) => (
    <Scoreboard
      rail
      teams={teams}
      members={roster}
      connected={channel.connected}
      tools={
        hostView && (
          <HostTools
            teams={teams}
            busy={pending !== null}
            onEnd={() => run("end_game", { name: "end_game", expectedGameVersion: gameVersion })}
          />
        )
      }
    />
  );

  if (view.phase === "board") {
    const tiles = view.board.flatMap((category) => category.tiles);
    const finished = tiles.filter((tile) => tile.state === "resolved").length;
    // The web board suggests a turn. The host can still open any unfinished tile.
    const activeTeam = finished % 2 === 0 ? 1 : 2;
    const progress = `سؤال ${formatNumber(finished)} من ${formatNumber(tiles.length)}`;
    return (
      <div className="board-layout board-game">
        <Board
          view={view}
          categories={categories}
          canOpen={hostView}
          activeTeamName={view.teams.find((team) => team.number === activeTeam)?.name}
          pending={pending}
          onOpen={(boardPosition, questionPosition) =>
            run(`${boardPosition}:${questionPosition}`, { name: "open_question", expectedGameVersion: gameVersion, boardPosition, questionPosition })
          }
        />
        <Scoreboard teams={view.teams} members={roster} connected={channel.connected} activeTeam={activeTeam} />
        <footer className="board-footer">
          <div className="board-progress">
            <label htmlFor="board-progress">{progress}</label>
            <progress id="board-progress" value={finished} max={tiles.length || 1} />
          </div>
          <div className="board-feedback">
            <p role="status">{!problem && boardStatus(pending, hostView)}</p>
            {problem && <ErrorBanner className="px-2 py-1 text-sm leading-tight">{problem}</ErrorBanner>}
          </div>
          {hostView && (
            <HostTools
              teams={view.teams}
              busy={pending !== null}
              onAdjust={(teamNumber, targetTotal) => track("adjust_score", { name: "adjust_score", expectedGameVersion: gameVersion, teamNumber, targetTotal })}
              onEnd={() => run("end_game", { name: "end_game", expectedGameVersion: gameVersion })}
            />
          )}
        </footer>
      </div>
    );
  }

  const question = view as QuestionView;
  const pointer = { expectedGameVersion: gameVersion, boardPosition: question.boardPosition, questionPosition: question.questionPosition };
  const column = lastBoard?.board.find((c) => c.boardPosition === question.boardPosition);
  const toneIndex = (column && categories.get(column.categoryId)?.index) ?? question.boardPosition;

  return (
    <div className="flex flex-1 flex-col">
      <QuestionScreen
        view={question}
        categoryName={column?.name}
        tone={toneAt(toneIndex)}
        isHost={isHost}
        mediaSource={{ gameId, links: channel.media }}
        clockOffsetMs={channel.clockOffsetMs}
        live={channel.status === "live"}
        playback={channel.playback}
        onPlayback={reportPlayback}
        pending={pending}
        problem={problem}
        onAct={(name: QuestionAction) => run(name, { name, ...pointer })}
        side={scoreboard(question.teams)}
        onResolve={(winner: TeamNumber | null, points) =>
          run("resolve_question", { name: "resolve_question", ...pointer, winningTeamNumber: winner, ...(points === undefined ? {} : { awardedPoints: points }) })
        }
      />
    </div>
  );
}
