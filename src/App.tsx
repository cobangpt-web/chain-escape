import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "./components/Button";
import { ChainTimeline } from "./components/ChainTimeline";
import { GameCanvas } from "./components/GameCanvas";
import {
  ArrowRightIcon,
  BlocksIcon,
  CheckIcon,
  DoorIcon,
  FlagIcon,
  GhostIcon,
  HammerIcon,
  LinkIcon,
  LockIcon,
  PlayIcon,
  RotateIcon,
  ShareIcon,
  UsersIcon,
  VolumeIcon,
  VolumeOffIcon,
} from "./components/Icons";
import { TouchControls, type TouchAction } from "./components/TouchControls";
import { GameAudio } from "./game/audio";
import {
  allEditsBeforeAttempt,
  appendAttempt,
  buildShareUrl,
  createChain,
  readChainFromLocation,
  sanitizePlayerName,
  sanitizeRoomTitle,
} from "./game/chain";
import { InputController } from "./game/input";
import { EDIT_SLOTS, createRuntimeLevel, getAvailableEdits } from "./game/level";
import { createGameState, stepGame } from "./game/model";
import { createReplayFrames, InputRecorder, verifyChainIntegrity } from "./game/replay";
import {
  GAME_HZ,
  MAX_TICKS,
  type AttemptRecord,
  type ChainState,
  type EditOperation,
  type GameState,
  type PlayerState,
  type Point,
  type RuntimeLevel,
} from "./game/types";

type Screen = "home" | "room" | "briefing" | "countdown" | "playing" | "edit" | "share" | "result" | "montage";
type EditCategory = "platform" | "wall" | "door";

const EMPTY_CHAIN = createChain("loading", "새 감옥");
function editsForChain(chain: ChainState): EditOperation[] {
  return allEditsBeforeAttempt(chain, chain.attempts.length);
}

function editTitle(edit: EditOperation): string {
  if (edit.type === "platform") {
    return EDIT_SLOTS.find((slot) => slot.id === edit.slot)?.label ?? "발판 설치";
  }
  if (edit.type === "wall") return edit.direction < 0 ? "이동 벽을 왼쪽으로" : "이동 벽을 오른쪽으로";
  return "출구 문 개방";
}

function formatTime(ticks: number): string {
  const seconds = Math.max(0, ticks) / GAME_HZ;
  return seconds.toFixed(2).padStart(5, "0");
}

function finalTime(chain: ChainState): string {
  const winner = chain.attempts.at(-1);
  return winner ? `${formatTime(winner.ticks)}초` : "—";
}

function totalDeaths(chain: ChainState): number {
  return chain.attempts.reduce((sum, attempt) => sum + attempt.deaths, 0);
}

function playerNameFromStorage(): string {
  try {
    return localStorage.getItem("chain-escape.player") ?? "";
  } catch {
    return "";
  }
}

export function App() {
  const [chain, setChain] = useState<ChainState>(EMPTY_CHAIN);
  const [screen, setScreen] = useState<Screen>("home");
  const [name, setName] = useState("");
  const [draftRoomTitle, setDraftRoomTitle] = useState("");
  const [muted, setMuted] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [displayTick, setDisplayTick] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<EditCategory>("platform");
  const [selectedEdit, setSelectedEdit] = useState<EditOperation | null>(null);
  const [pendingAttempt, setPendingAttempt] = useState<AttemptRecord | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [montageIndex, setMontageIndex] = useState(0);
  const [montagePaused, setMontagePaused] = useState(false);

  const audioRef = useRef(new GameAudio());
  const inputRef = useRef<InputController | null>(null);
  const recorderRef = useRef<InputRecorder | null>(null);
  const levelRef = useRef<RuntimeLevel>(createRuntimeLevel([]));
  const stateRef = useRef<GameState>(createGameState(levelRef.current));
  const ghostRef = useRef<PlayerState | null>(null);
  const ghostFramesRef = useRef<ReturnType<typeof createReplayFrames>>([]);
  const gameLoopRef = useRef<number | null>(null);
  const lastPositionRef = useRef<Point | null>(null);
  const montageFrameRef = useRef(0);
  const montageFramesRef = useRef<ReturnType<typeof createReplayFrames>>([]);

  const currentEdits = useMemo(() => editsForChain(chain), [chain]);
  const availableEdits = useMemo(() => getAvailableEdits(currentEdits), [currentEdits]);
  const previousAttempt = chain.attempts.at(-1) ?? null;
  const attemptNumber = chain.attempts.length + 1;
  const lastPosition = lastPositionRef.current;

  useEffect(() => {
    const restored = readChainFromLocation(window.location);
    const hadPayload = new URLSearchParams(window.location.search).has("c");
    if (hadPayload && !restored) setLinkError(true);
    const verified = restored && verifyChainIntegrity(restored) ? restored : null;
    if (restored && !verified) setLinkError(true);
    const initial = verified ?? EMPTY_CHAIN;
    setChain(initial);
    if (verified) {
      setShareUrl(buildShareUrl(initial, window.location.href));
      setScreen(initial.completed ? "result" : "room");
    }
    setName(playerNameFromStorage());
  }, []);

  useEffect(() => {
    const input = new InputController();
    inputRef.current = input;
    return () => {
      input.destroy();
      inputRef.current = null;
      audioRef.current.dispose();
    };
  }, []);

  useEffect(() => {
    audioRef.current.setMuted(muted);
  }, [muted]);

  const prepareLevel = useCallback((sourceChain: ChainState) => {
    const edits = editsForChain(sourceChain);
    levelRef.current = createRuntimeLevel(edits);
    stateRef.current = createGameState(levelRef.current);
    ghostRef.current = null;
    ghostFramesRef.current = [];
    const previousIndex = sourceChain.attempts.length - 1;
    if (previousIndex >= 0) {
      const frames = createReplayFrames(sourceChain, previousIndex);
      ghostFramesRef.current = frames;
      ghostRef.current = frames[0]?.player ?? null;
    }
    lastPositionRef.current = null;
    setDisplayTick(0);
  }, []);

  const enterBriefing = useCallback(async () => {
    await audioRef.current.unlock();
    audioRef.current.ui();
    const cleanName = sanitizePlayerName(name);
    setName(cleanName);
    try {
      localStorage.setItem("chain-escape.player", cleanName);
    } catch {
      // Local persistence is optional.
    }
    prepareLevel(chain);
    setScreen("briefing");
  }, [chain, name, prepareLevel]);

  const createRoom = useCallback(() => {
    audioRef.current.ui();
    const created = createChain(undefined, sanitizeRoomTitle(draftRoomTitle));
    setChain(created);
    const roomUrl = buildShareUrl(created, window.location.href);
    setShareUrl(roomUrl);
    window.history.replaceState(null, "", roomUrl);
    setLinkError(false);
    setDraftRoomTitle("");
    setScreen("room");
  }, [draftRoomTitle]);

  const beginCountdown = useCallback(() => {
    audioRef.current.ui();
    prepareLevel(chain);
    setPendingAttempt(null);
    setSelectedEdit(null);
    setSelectedCategory("platform");
    setCountdown(3);
    setScreen("countdown");
  }, [chain, prepareLevel]);

  useEffect(() => {
    if (screen !== "countdown") return;
    let value = 3;
    setCountdown(value);
    audioRef.current.countdown(false);
    const timer = window.setInterval(() => {
      value -= 1;
      if (value > 0) {
        setCountdown(value);
        audioRef.current.countdown(false);
        return;
      }
      window.clearInterval(timer);
      setCountdown(0);
      audioRef.current.countdown(true);
      recorderRef.current = new InputRecorder(0);
      inputRef.current?.setActive(true);
      setScreen("playing");
    }, 650);
    return () => window.clearInterval(timer);
  }, [screen]);

  useEffect(() => {
    if (screen !== "playing") return;
    let accumulator = 0;
    let previous = performance.now();
    let lastUiTick = -1;
    let lastVy = stateRef.current.player.vy;
    let previousDeaths = stateRef.current.deaths;
    const stepMs = 1000 / GAME_HZ;

    const loop = (now: number) => {
      accumulator += Math.min(now - previous, 50);
      previous = now;
      while (accumulator >= stepMs && stateRef.current.outcome === "running") {
        const mask = inputRef.current?.getMask() ?? 0;
        recorderRef.current?.record(stateRef.current.tick, mask);
        const before = stateRef.current;
        const next = stepGame(before, levelRef.current, mask);
        stateRef.current = next;
        const ghostFrame = ghostFramesRef.current[Math.min(next.tick, ghostFramesRef.current.length - 1)];
        ghostRef.current = ghostFrame?.player ?? null;
        if (lastVy >= 0 && next.player.vy < 0) audioRef.current.jump();
        if (next.deaths > previousDeaths) audioRef.current.death();
        lastVy = next.player.vy;
        previousDeaths = next.deaths;
        accumulator -= stepMs;
      }

      const secondTick = Math.floor(stateRef.current.tick / 3);
      if (secondTick !== lastUiTick) {
        lastUiTick = secondTick;
        setDisplayTick(stateRef.current.tick);
      }

      if (stateRef.current.outcome !== "running") {
        inputRef.current?.setActive(false);
        lastPositionRef.current = { x: stateRef.current.player.x, y: stateRef.current.player.y };
        const escaped = stateRef.current.outcome === "escaped";
        const attempt: AttemptRecord = {
          player: sanitizePlayerName(name),
          ticks: escaped ? Math.max(1, stateRef.current.tick) : MAX_TICKS,
          deaths: stateRef.current.deaths,
          inputs: recorderRef.current?.finish() ?? [{ tick: 0, mask: 0 }],
          escaped,
        };
        if (escaped) {
          const completed = appendAttempt(chain, attempt);
          setChain(completed);
          const completedUrl = buildShareUrl(completed, window.location.href);
          setShareUrl(completedUrl);
          window.history.replaceState(null, "", completedUrl);
          audioRef.current.escape();
          setScreen("result");
        } else {
          setPendingAttempt(attempt);
          setScreen("edit");
        }
        return;
      }
      gameLoopRef.current = window.requestAnimationFrame(loop);
    };

    gameLoopRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (gameLoopRef.current !== null) window.cancelAnimationFrame(gameLoopRef.current);
      gameLoopRef.current = null;
      inputRef.current?.setActive(false);
    };
  }, [chain, name, screen]);

  const chooseCategory = (category: EditCategory) => {
    audioRef.current.ui();
    setSelectedCategory(category);
    const first = availableEdits.find((edit) => edit.type === category) ?? null;
    setSelectedEdit(first);
  };

  const confirmEdit = () => {
    if (!pendingAttempt || !selectedEdit) return;
    audioRef.current.edit();
    const nextChain = appendAttempt(chain, { ...pendingAttempt, edit: selectedEdit });
    const url = buildShareUrl(nextChain, window.location.href);
    setChain(nextChain);
    setShareUrl(url);
    window.history.replaceState(null, "", url);
    setCopied(false);
    setScreen("share");
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      audioRef.current.ui();
    } catch {
      window.prompt("아래 링크를 복사해 친구에게 보내세요.", shareUrl);
    }
  };

  const shareLink = async () => {
    if (!navigator.share) {
      await copyLink();
      return;
    }
    try {
      await navigator.share({
        title: "연쇄 탈옥 — 이어서 탈출해 줘!",
        text: chain.completed
          ? `우리는 ${chain.attempts.length}번 만에 탈출했어. 너라면 더 적게 깰 수 있어?`
          : "내가 고친 감옥이야. 너라면 깰 수 있어?",
        url: shareUrl,
      });
    } catch {
      // User cancellation is not an error state.
    }
  };

  const playOwnLink = () => {
    window.history.replaceState(null, "", shareUrl);
    prepareLevel(chain);
    setScreen("briefing");
  };

  const startMontage = () => {
    montageFrameRef.current = 0;
    montageFramesRef.current = [];
    setMontageIndex(0);
    setMontagePaused(false);
    setScreen("montage");
  };

  useEffect(() => {
    if (screen !== "montage" || chain.attempts.length === 0) return;
    const attempt = chain.attempts[montageIndex];
    const historicalEdits = allEditsBeforeAttempt(chain, montageIndex);
    levelRef.current = createRuntimeLevel(historicalEdits);
    montageFramesRef.current = createReplayFrames(attempt, historicalEdits);
    montageFrameRef.current = 0;
    stateRef.current = createGameState(levelRef.current);
    ghostRef.current = null;
    setDisplayTick(0);
  }, [chain, montageIndex, screen]);

  useEffect(() => {
    if (screen !== "montage" || montagePaused || chain.attempts.length === 0) return;
    const frames = montageFramesRef.current;
    if (frames.length === 0) return;
    let finishTimer: number | null = null;
    const timer = window.setInterval(() => {
      montageFrameRef.current = Math.min(montageFrameRef.current + 2, frames.length - 1);
      const frame = frames[montageFrameRef.current];
      if (frame) {
        stateRef.current = { ...stateRef.current, tick: frame.tick, outcome: frame.outcome, player: frame.player };
        setDisplayTick(frame.tick);
      }
      if (montageFrameRef.current >= frames.length - 1) {
        window.clearInterval(timer);
        finishTimer = window.setTimeout(() => {
          if (montageIndex < chain.attempts.length - 1) setMontageIndex((value) => value + 1);
          else setScreen("result");
        }, 700);
      }
    }, 1000 / GAME_HZ);
    return () => {
      window.clearInterval(timer);
      if (finishTimer !== null) window.clearTimeout(finishTimer);
    };
  }, [chain, montageIndex, montagePaused, screen]);

  const resetChain = () => {
    const fresh = createChain("loading", "새 감옥");
    setChain(fresh);
    setShareUrl("");
    setDraftRoomTitle("");
    setSelectedEdit(null);
    setPendingAttempt(null);
    window.history.replaceState(null, "", window.location.pathname);
    setScreen("home");
  };

  const toggleMuted = () => setMuted((value) => !value);

  if (screen === "home") {
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted}>
        <main id="main-content" tabIndex={-1} className="home-layout mx-auto grid min-h-[calc(100dvh-5rem)] w-full max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-[1.05fr_.95fr] lg:px-8">
          <section className="home-copy relative z-10">
            <div className="home-badge mb-6 inline-flex items-center gap-2 rounded-full border border-primary-muted bg-primary-soft px-3 py-1.5 text-xs font-black tracking-[0.16em] text-primary">
              <LinkIcon className="size-4" /> 비동기 협력 탈출
            </div>
            <h1 className="max-w-2xl text-5xl font-black leading-[0.95] tracking-[-0.055em] sm:text-7xl">
              20초.<br />한 번.<br /><span className="text-primary">한 칸.</span>
            </h1>
            <p className="home-description mt-6 max-w-lg text-base leading-7 text-muted-foreground sm:text-lg">
              내가 못 빠져나간 감옥을 친구가 이어서 탈출합니다. 당신의 움직임은 유령이 되고, 실패는 다음 사람을 위한 한 칸의 설계도가 됩니다.
            </p>

            {linkError && (
              <div role="alert" className="mt-5 rounded-xl border border-danger-muted bg-danger-soft px-4 py-3 text-sm text-danger">
                공유 링크가 손상되어 새 감옥으로 시작합니다.
              </div>
            )}

            <form
              className="home-form mt-7 flex max-w-md flex-col gap-3 sm:flex-row"
              onSubmit={(event) => { event.preventDefault(); createRoom(); }}
            >
              <label className="sr-only" htmlFor="room-title">방 제목</label>
              <input
                id="room-title"
                value={draftRoomTitle}
                onChange={(event) => setDraftRoomTitle(event.target.value)}
                maxLength={32}
                placeholder="방제: 야간 교도소 A동"
                autoComplete="off"
                className="min-h-14 min-w-0 flex-1 rounded-xl border border-border bg-surface px-4 text-base font-bold text-foreground outline-none placeholder:text-muted-foreground/65 focus:border-primary focus:ring-2 focus:ring-primary-glow"
              />
              <Button type="submit" size="lg" disabled={draftRoomTitle.trim().length === 0}>
                방 만들기<ArrowRightIcon className="size-5" />
              </Button>
            </form>
            <p className="mt-3 max-w-md text-xs leading-5 text-muted-foreground">방을 만들면 고유한 감옥 코드가 생깁니다. 친구는 초대 링크로 같은 방에 들어와 이어서 도전합니다.</p>

            <section className="home-howto mt-8 max-w-xl" aria-labelledby="how-to-play-title">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="how-to-play-title" className="text-xs font-black tracking-[0.18em] text-primary">HOW TO ESCAPE</h2>
                <span className="text-xs text-muted-foreground">친구와 이어서 깨는 20초</span>
              </div>
              <ol className="grid gap-2 sm:grid-cols-3">
                <li className="howto-card">
                  <span className="howto-number">01</span>
                  <PlayIcon className="howto-icon text-primary" />
                  <strong>20초 도전</strong>
                  <span>같은 시작점에서 출구까지 달려요.</span>
                </li>
                <li className="howto-card">
                  <span className="howto-number">02</span>
                  <HammerIcon className="howto-icon text-accent-strong" />
                  <strong>한 칸 수정</strong>
                  <span>실패하면 발판·벽·문 중 하나를 바꿔요.</span>
                </li>
                <li className="howto-card">
                  <span className="howto-number">03</span>
                  <LinkIcon className="howto-icon text-ghost" />
                  <strong>링크 전달</strong>
                  <span>내 흔적을 다음 사람에게 보내요.</span>
                </li>
              </ol>
              <p className="mt-3 rounded-xl border border-border bg-surface-subtle/80 px-4 py-3 text-sm leading-6 text-muted-foreground">
                <span className="font-black text-foreground">핵심은 협력</span> — 누군가는 점프를 남기고, 누군가는 문을 열고, 마지막 사람이 탈출합니다.
              </p>
            </section>

            <div className="home-stats mt-8 grid max-w-lg grid-cols-3 gap-3 text-center text-xs text-muted-foreground">
              <div className="rounded-xl border border-border bg-surface-subtle p-3"><strong className="mb-1 block text-lg text-foreground">20<span className="text-xs">초</span></strong>도전 시간</div>
              <div className="rounded-xl border border-border bg-surface-subtle p-3"><strong className="mb-1 block text-lg text-foreground">1<span className="text-xs">칸</span></strong>실패 후 수정</div>
              <div className="rounded-xl border border-border bg-surface-subtle p-3"><strong className="mb-1 block text-lg text-foreground">∞</strong>이어지는 체인</div>
            </div>
          </section>

          <section className="home-preview relative mx-auto w-full max-w-xl" aria-label="게임 미리보기">
            <div className="home-preview-halo absolute -inset-12 -z-10 rounded-full blur-3xl" />
            <div className="game-frame animate-float">
              <GameCanvas levelRef={{ current: createRuntimeLevel([]) }} stateRef={{ current: createGameState(createRuntimeLevel([])) }} />
              <div className="absolute inset-x-4 top-4 z-20 flex justify-between">
                <span className="rounded-lg border border-border bg-background/80 px-3 py-2 font-mono text-xs font-black backdrop-blur">도전 #1</span>
                <span className="rounded-lg border border-danger-muted bg-background/80 px-3 py-2 font-mono text-sm font-black text-danger backdrop-blur">20.00</span>
              </div>
              <div className="absolute inset-x-4 bottom-4 z-20 rounded-xl border border-primary-muted bg-background/90 p-3 backdrop-blur">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-primary">목표: 오른쪽 출구</span>
                  <span className="text-muted-foreground">A D · Space</span>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground"><GhostIcon className="size-4 text-ghost" /> 친구의 실패가 공략 힌트로 재생됩니다</div>
          </section>
        </main>
      </AppShell>
    );
  }

  if (screen === "room") {
    const waiting = chain.attempts.length === 0;
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted} compact>
        <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-5xl flex-col justify-center gap-5 px-4 py-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="text-xs font-black tracking-[0.2em] text-primary">ROOM {chain.id.slice(0, 6).toUpperCase()}</span>
              <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">{chain.title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">이 주소를 공유하면 같은 감옥에 이어서 들어옵니다.</p>
            </div>
            <span className={`room-status-badge ${waiting ? "room-status-waiting" : "room-status-active"}`}>
              <span className="room-status-dot" />{waiting ? "도전 대기" : "진행 중"}
            </span>
          </header>

          <section className="room-panel panel-glow rounded-3xl border border-border bg-surface-subtle p-5 sm:p-8">
            <div className="grid gap-6 lg:grid-cols-[1.05fr_.95fr] lg:items-center">
              <div>
                <div className="flex items-center gap-3">
                  <span className="grid size-12 place-items-center rounded-2xl border border-primary-muted bg-primary-soft text-primary"><LockIcon className="size-6" /></span>
                  <div>
                    <span className="text-xs font-black tracking-[0.16em] text-muted-foreground">CELLBLOCK A · SINGLE ROOM</span>
                    <strong className="mt-1 block text-lg">한 감옥, 여러 명의 흔적</strong>
                  </div>
                </div>
                <p className="mt-5 max-w-lg text-sm leading-7 text-muted-foreground">
                  {waiting
                    ? "첫 도전자를 기다리는 중입니다. 먼저 20초 동안 출구를 찾아보세요. 실패하면 다음 사람에게 남길 한 칸을 선택할 수 있습니다."
                    : `${chain.attempts.length}명의 흔적이 쌓였습니다. 이전 플레이어의 유령을 보고, 바뀐 감옥에서 다음 도전을 이어가세요.`}
                </p>
                <div className="mt-6 grid grid-cols-3 gap-2 text-center text-xs text-muted-foreground">
                  <div className="rounded-xl border border-border bg-background/50 p-3"><strong className="block text-xl text-foreground">{chain.attempts.length}</strong>도전 기록</div>
                  <div className="rounded-xl border border-border bg-background/50 p-3"><strong className="block text-xl text-foreground">{currentEdits.length}</strong>감옥 수정</div>
                  <div className="rounded-xl border border-border bg-background/50 p-3"><strong className="block text-xl text-foreground">20초</strong>제한 시간</div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-background/45 p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div><span className="text-xs font-black tracking-[0.16em] text-primary">NEXT PLAYER</span><strong className="mt-1 block">당신의 이름을 남겨 주세요</strong></div>
                  <GhostIcon className="size-7 text-ghost" />
                </div>
                <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void enterBriefing(); }}>
                  <label className="sr-only" htmlFor="player-name">플레이어 이름</label>
                  <input
                    id="player-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={24}
                    placeholder="플레이어 이름"
                    autoComplete="nickname"
                    className="min-h-13 rounded-xl border border-border bg-surface px-4 text-base font-bold text-foreground outline-none placeholder:text-muted-foreground/65 focus:border-primary focus:ring-2 focus:ring-primary-glow"
                  />
                  <Button type="submit" size="lg" disabled={name.trim().length === 0}><PlayIcon className="size-5 fill-current" />{waiting ? "첫 도전 시작" : "이어 탈출하기"}<ArrowRightIcon className="size-5" /></Button>
                </form>
                <p className="mt-3 text-center text-xs leading-5 text-muted-foreground">실패하면 감옥을 한 칸 바꾸고 다음 사람에게 넘깁니다.</p>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-border bg-background/35 p-4">
              <div className="mb-3 flex items-center justify-between gap-3"><strong className="text-sm">연쇄 기록</strong><span className="text-xs text-muted-foreground">방 코드 {chain.id.slice(0, 6).toUpperCase()}</span></div>
              {chain.attempts.length > 0 ? <ChainTimeline attempts={chain.attempts} compact={chain.attempts.length > 4} /> : <p className="text-sm text-muted-foreground">아직 아무도 도전하지 않았습니다. 첫 번째 흔적을 남겨 보세요.</p>}
            </div>
          </section>
        </main>
      </AppShell>
    );
  }

  if (screen === "briefing") {
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted} compact>
        <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-6xl flex-col justify-center gap-5 px-4 py-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-xs font-black tracking-[0.2em] text-primary">CHAIN {chain.id.slice(0, 6).toUpperCase()}</span>
              <h1 className="mt-1 text-3xl font-black tracking-tight">도전 #{attemptNumber} 브리핑</h1>
            </div>
            <div className="flex gap-2 text-xs">
              <span className="rounded-lg border border-border bg-surface px-3 py-2"><UsersIcon className="mr-1 inline size-4" />{chain.attempts.length}명 흔적</span>
              <span className="rounded-lg border border-border bg-surface px-3 py-2"><LockIcon className="mr-1 inline size-4" />같은 시작점</span>
            </div>
          </div>

          <div className="game-frame">
            <GameCanvas levelRef={levelRef} stateRef={stateRef} ghostRef={ghostRef} />
            <div className="absolute inset-0 z-20 grid place-items-center bg-background/20 pointer-events-none">
              <div className="rounded-xl border border-primary-muted bg-background/90 px-5 py-3 text-center backdrop-blur">
                <FlagIcon className="mx-auto mb-1 size-6 text-primary" />
                <strong className="block">오른쪽 출구까지 20초</strong>
                <span className="text-xs text-muted-foreground">떨어져도 시간은 멈추지 않습니다</span>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
            <ChainTimeline attempts={chain.attempts} compact={chain.attempts.length > 4} />
            <Button size="lg" onClick={beginCountdown}><PlayIcon className="size-5 fill-current" />20초 도전 시작</Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">이동 A/D 또는 ←/→ · 점프 Space/W/↑ · 모바일은 화면 버튼</p>
        </main>
      </AppShell>
    );
  }

  if (screen === "countdown" || screen === "playing") {
    const remaining = Math.max(0, MAX_TICKS - displayTick);
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted} compact>
        <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-6xl flex-col justify-start px-3 py-3 sm:justify-center sm:px-5">
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-xs font-black">도전 #{attemptNumber}</span>
              {previousAttempt && <span className="short-landscape-hide inline-flex items-center gap-1 text-xs text-ghost"><GhostIcon className="size-4" />{previousAttempt.player}</span>}
            </div>
            <div aria-live="polite" className={`font-mono text-2xl font-black tabular-nums ${remaining <= GAME_HZ * 5 ? "timer-critical" : "text-foreground"}`}>
              {formatTime(remaining)}
            </div>
          </div>
          <div className="game-frame">
            <GameCanvas levelRef={levelRef} stateRef={stateRef} ghostRef={ghostRef} />
            <TouchControls disabled={screen !== "playing"} onChange={(action: TouchAction, pressed) => inputRef.current?.setTouch(action, pressed)} />
            {screen === "countdown" && (
              <div className="absolute inset-0 z-30 grid place-items-center bg-background/52 backdrop-blur-[2px]">
                <div className="text-center"><span className="countdown-number">{countdown || "GO"}</span><span className="mt-4 block text-sm font-black tracking-[0.25em] text-primary">흔적을 남겨라</span></div>
              </div>
            )}
          </div>
          <div className="short-landscape-hide mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>출구 <FlagIcon className="inline size-4 text-primary" /> 오른쪽 끝</span>
            <span className="hidden sm:inline">A D 이동 · Space 점프</span>
            <span>사망 {stateRef.current.deaths}</span>
          </div>
        </main>
      </AppShell>
    );
  }

  if (screen === "edit") {
    if (availableEdits.length === 0) {
      return (
        <AppShell muted={muted} onToggleMuted={toggleMuted} compact>
          <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-[calc(100dvh-4rem)] w-full max-w-4xl place-items-center px-4 py-8">
            <section className="w-full rounded-3xl border border-warning/50 bg-surface-subtle p-6 text-center sm:p-9">
              <HammerIcon className="mx-auto size-12 text-warning" />
              <p className="mt-4 text-xs font-black tracking-[0.2em] text-warning">CHAIN LIMIT</p>
              <h1 className="mt-2 text-3xl font-black">수정 가능한 칸을 모두 사용했습니다</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">이 감옥에는 더 손댈 곳이 없습니다. 지금까지의 흔적은 끝났지만, 새 감옥에서는 다시 첫 한 칸부터 시작할 수 있어요.</p>
              <div className="mx-auto mt-6 max-w-xl"><ChainTimeline attempts={chain.attempts} compact /></div>
              <Button size="lg" className="mt-6" onClick={resetChain}><RotateIcon className="size-5" />새 체인 시작</Button>
            </section>
          </main>
        </AppShell>
      );
    }
    const platformOptions = availableEdits.filter((edit): edit is Extract<EditOperation, { type: "platform" }> => edit.type === "platform");
    const categoryAvailable = (category: EditCategory) => availableEdits.some((edit) => edit.type === category);
    const highlightedSlot = selectedEdit?.type === "platform" ? selectedEdit.slot : null;
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted} compact>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 py-5">
          <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-xs font-black tracking-[0.2em] text-danger">20.00초 종료</span>
              <h1 className="mt-1 text-3xl font-black">딱 한 칸, 다음 사람을 도와주세요</h1>
              <p className="mt-1 text-sm text-muted-foreground">수정은 확정하면 되돌릴 수 없고 다음 감옥에 영구히 남습니다.</p>
            </div>
            <span className="rounded-lg border border-danger-muted bg-danger-soft px-3 py-2 text-xs font-black text-danger">사망 {pendingAttempt?.deaths ?? 0}회</span>
          </header>

          <div className="grid gap-5 lg:grid-cols-[1.15fr_.85fr]">
            <div className="game-frame self-start">
              <GameCanvas
                levelRef={levelRef}
                stateRef={stateRef}
                editSlots={selectedCategory === "platform" ? EDIT_SLOTS : undefined}
                highlightedSlot={highlightedSlot}
                previewEdit={selectedEdit}
                lastPosition={lastPosition}
              />
              <div className="absolute left-3 top-3 z-20 rounded-lg border border-border bg-background/85 px-3 py-2 text-xs backdrop-blur"><span className="text-warning">◆</span> 마지막 도달 위치</div>
            </div>

            <section className="rounded-2xl border border-border bg-surface-subtle p-4 sm:p-5">
              <div className="grid grid-cols-3 gap-2">
                <button className="edit-card p-3" aria-pressed={selectedCategory === "platform"} data-selected={selectedCategory === "platform"} disabled={!categoryAvailable("platform")} onClick={() => chooseCategory("platform")}>
                  <BlocksIcon className="mb-3 size-6 text-primary" /><strong className="block text-sm">발판 설치</strong><span className="mt-1 block text-[11px] text-muted-foreground">빈 슬롯 한 곳</span>
                </button>
                <button className="edit-card p-3" aria-pressed={selectedCategory === "wall"} data-selected={selectedCategory === "wall"} disabled={!categoryAvailable("wall")} onClick={() => chooseCategory("wall")}>
                  <HammerIcon className="mb-3 size-6 text-primary" /><strong className="block text-sm">벽 이동</strong><span className="mt-1 block text-[11px] text-muted-foreground">상부 우회로</span>
                </button>
                <button className="edit-card p-3" aria-pressed={selectedCategory === "door"} data-selected={selectedCategory === "door"} disabled={!categoryAvailable("door")} onClick={() => chooseCategory("door")}>
                  <DoorIcon className="mb-3 size-6 text-primary" /><strong className="block text-sm">문 개방</strong><span className="mt-1 block text-[11px] text-muted-foreground">하부 안전로</span>
                </button>
              </div>

              <div className="mt-4 min-h-40 rounded-xl border border-border bg-background/40 p-4">
                {selectedCategory === "platform" && (
                  <div>
                    <strong className="text-sm">빛나는 슬롯 하나를 고르세요</strong>
                    <div className="mt-3 grid max-h-44 grid-cols-2 gap-2 overflow-y-auto pr-1">
                      {platformOptions.map((edit) => {
                        const slot = EDIT_SLOTS.find((item) => item.id === edit.slot)!;
                        const selected = selectedEdit?.type === "platform" && selectedEdit.slot === edit.slot;
                        return <button key={edit.slot} aria-pressed={selected} onClick={() => { audioRef.current.ui(); setSelectedEdit(edit); }} className={`rounded-lg border p-2 text-left text-xs ${selected ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-muted-foreground hover:border-primary-muted"}`}><strong className="block text-foreground">{slot.label}</strong>{slot.hint}</button>;
                      })}
                    </div>
                  </div>
                )}
                {selectedCategory === "wall" && (
                  <div className="grid grid-cols-2 gap-2">
                    {availableEdits.filter((edit) => edit.type === "wall").map((edit) => <button key={`wall-${edit.direction}`} aria-pressed={selectedEdit?.type === "wall" && selectedEdit.direction === edit.direction} onClick={() => { audioRef.current.ui(); setSelectedEdit(edit); }} className={`rounded-xl border p-4 text-left ${selectedEdit?.type === "wall" && selectedEdit.direction === edit.direction ? "border-primary bg-primary-soft" : "border-border bg-surface"}`}><HammerIcon className="mb-2 size-5 text-primary"/><strong className="block text-sm">{edit.direction < 0 ? "왼쪽으로 이동" : "오른쪽으로 이동"}</strong><span className="text-xs text-muted-foreground">벽을 발판처럼 활용</span></button>)}
                  </div>
                )}
                {selectedCategory === "door" && (
                  <button disabled={!categoryAvailable("door")} aria-pressed={selectedEdit?.type === "door"} onClick={() => setSelectedEdit({ type: "door", slot: "exit-door" })} className={`w-full rounded-xl border p-4 text-left ${selectedEdit?.type === "door" ? "border-primary bg-primary-soft" : "border-border bg-surface"}`}><DoorIcon className="mb-2 size-6 text-primary"/><strong className="block">잠금문을 영구 개방</strong><span className="text-xs text-muted-foreground">느리지만 점프가 적은 하부 경로를 엽니다.</span></button>
                )}
              </div>

              <div className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm">
                {selectedEdit ? <><span className="text-primary">선택됨</span><strong className="ml-2">{editTitle(selectedEdit)}</strong></> : <span className="text-muted-foreground">수정 위치를 선택해 주세요</span>}
              </div>
              <Button wide size="lg" className="mt-3" disabled={!selectedEdit} onClick={confirmEdit}><CheckIcon className="size-5" />이 한 칸 등록하고 넘기기</Button>
            </section>
          </div>
        </main>
      </AppShell>
    );
  }

  if (screen === "share") {
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted}>
        <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-[calc(100dvh-5rem)] w-full max-w-5xl place-items-center px-4 py-8">
          <section className="panel-glow w-full rounded-3xl border border-border bg-surface-subtle p-5 shadow-2xl sm:p-8">
            <div className="mx-auto max-w-2xl text-center">
              <span className="mx-auto grid size-16 place-items-center rounded-2xl border border-primary-muted bg-primary-soft text-primary shadow-[0_0_40px_var(--color-primary-glow)]"><LinkIcon className="size-8" /></span>
              <p className="mt-5 text-xs font-black tracking-[0.2em] text-primary">감옥 수정 완료</p>
              <h1 className="mt-2 text-3xl font-black sm:text-5xl">이제 다음 탈옥수 차례입니다</h1>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">{chain.title}에 당신의 유령과 <strong className="text-foreground">{chain.attempts.at(-1)?.edit ? editTitle(chain.attempts.at(-1)!.edit!) : "수정"}</strong>이 등록됐습니다.</p>
            </div>

            <div className="mx-auto mt-7 max-w-3xl rounded-2xl border border-border bg-background/55 p-4">
              <ChainTimeline attempts={chain.attempts} compact />
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
                <code className="share-code min-w-0 flex-1 truncate text-xs text-muted-foreground">{shareUrl}</code>
                <Button size="sm" variant="secondary" onClick={() => void copyLink()}>{copied ? <><CheckIcon className="size-4" />복사됨</> : <><LinkIcon className="size-4" />복사</>}</Button>
              </div>
            </div>

            <div className="mx-auto mt-5 grid max-w-3xl gap-3 sm:grid-cols-2">
              <Button size="lg" onClick={() => void shareLink()}><ShareIcon className="size-5" />친구에게 보내기</Button>
              <Button size="lg" variant="secondary" onClick={playOwnLink}><PlayIcon className="size-5" />내가 한 번 더 이어하기</Button>
            </div>
            <p className="mt-5 text-center text-xs text-muted-foreground">“내가 고친 감옥이야. 너라면 깰 수 있어?” · 방 코드 {chain.id.slice(0, 6).toUpperCase()}</p>
          </section>
        </main>
      </AppShell>
    );
  }

  if (screen === "montage") {
    const active = chain.attempts[montageIndex];
    return (
      <AppShell muted={muted} onToggleMuted={toggleMuted} compact>
        <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-6xl flex-col justify-center gap-4 px-4 py-4">
          <div className="flex items-end justify-between gap-3">
            <div><span className="text-xs font-black tracking-[0.2em] text-ghost">연쇄 리플레이</span><h1 className="text-2xl font-black">{montageIndex + 1}. {active?.player}</h1></div>
            <div className="text-right"><strong className="font-mono text-xl">{formatTime(displayTick)}</strong><span className="block text-xs text-muted-foreground">2× 재생</span></div>
          </div>
          <div className="game-frame"><GameCanvas levelRef={levelRef} stateRef={stateRef} /></div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ChainTimeline attempts={chain.attempts} activeIndex={montageIndex} compact />
            <div className="flex gap-2"><Button size="sm" variant="secondary" aria-label={montagePaused ? "연쇄 리플레이 재생" : "연쇄 리플레이 일시정지"} aria-pressed={montagePaused} onClick={() => setMontagePaused((value) => !value)}>{montagePaused ? <><PlayIcon className="size-4" />재생</> : "일시정지"}</Button><Button size="sm" variant="ghost" onClick={() => setScreen("result")}>건너뛰기</Button></div>
          </div>
        </main>
      </AppShell>
    );
  }

  return (
    <AppShell muted={muted} onToggleMuted={toggleMuted}>
      <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-[calc(100dvh-5rem)] w-full max-w-6xl flex-col justify-center px-4 py-8">
        <section className="relative overflow-hidden rounded-3xl border border-success-muted bg-surface-subtle p-5 sm:p-9">
          <div className="absolute -right-20 -top-20 size-72 rounded-full bg-success/10 blur-3xl" />
          <div className="relative text-center">
            <span className="mx-auto grid size-20 place-items-center rounded-3xl border border-success-muted bg-success-soft text-success shadow-[0_0_50px_rgba(145,247,161,.15)]"><FlagIcon className="size-10" /></span>
            <p className="mt-5 text-xs font-black tracking-[0.25em] text-success">탈출 완료 · {chain.title}</p>
            <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-6xl">{chain.attempts.length}번째 도전에서 탈출!</h1>
            <p className="mt-3 text-muted-foreground">혼자였다면 막혔을 감옥을, 흔적과 한 칸씩 이어서 열었습니다.</p>
          </div>

          <div className="relative mx-auto mt-8 grid max-w-3xl grid-cols-3 gap-3">
            <div className="rounded-2xl border border-border bg-background/55 p-4 text-center"><span className="block text-xs text-muted-foreground">체인 길이</span><strong className="mt-1 block text-3xl">{chain.attempts.length}</strong></div>
            <div className="rounded-2xl border border-border bg-background/55 p-4 text-center"><span className="block text-xs text-muted-foreground">전체 사망</span><strong className="mt-1 block text-3xl">{totalDeaths(chain)}</strong></div>
            <div className="rounded-2xl border border-border bg-background/55 p-4 text-center"><span className="block text-xs text-muted-foreground">최종 기록</span><strong className="mt-1 block font-mono text-xl sm:text-2xl">{finalTime(chain)}</strong></div>
          </div>

          <div className="relative mx-auto mt-7 max-w-4xl rounded-2xl border border-border bg-background/40 p-4"><ChainTimeline attempts={chain.attempts} /></div>

          <div className="relative mx-auto mt-6 grid max-w-3xl gap-3 sm:grid-cols-3">
            <Button size="lg" onClick={startMontage}><PlayIcon className="size-5 fill-current" />전체 플레이 보기</Button>
            <Button size="lg" variant="secondary" onClick={() => void shareLink()}><ShareIcon className="size-5" />결과 공유</Button>
            <Button size="lg" variant="ghost" onClick={resetChain}><RotateIcon className="size-5" />새 체인</Button>
          </div>
        </section>
      </main>
    </AppShell>
  );
}

interface AppShellProps {
  children: ReactNode;
  muted: boolean;
  onToggleMuted: () => void;
  compact?: boolean;
}

function AppShell({ children, muted, onToggleMuted, compact = false }: AppShellProps) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-foreground">
      <a href="#main-content" className="skip-link">본문으로 건너뛰기</a>
      <div className="app-grid pointer-events-none absolute inset-0 opacity-70" />
      <header className={`site-header relative z-40 mx-auto flex w-full max-w-7xl items-center justify-between px-4 ${compact ? "h-14" : "h-20"} sm:px-7`}>
        <a href="/" className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="연쇄 탈옥 처음으로">
          <span className="grid size-8 place-items-center rounded-lg border border-primary-muted bg-primary-soft text-primary"><LinkIcon className="size-4" /></span>
          <span className="font-black tracking-[-0.04em]">연쇄 탈옥</span>
        </a>
        <button type="button" onClick={onToggleMuted} className="grid size-10 place-items-center rounded-lg border border-border bg-surface text-muted-foreground transition hover:border-primary-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={muted ? "소리 켜기" : "소리 끄기"}>
          {muted ? <VolumeOffIcon className="size-4" /> : <VolumeIcon className="size-4" />}
        </button>
      </header>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
