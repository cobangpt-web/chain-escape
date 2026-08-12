import type { AttemptRecord } from "../game/types";
import { ArrowRightIcon, CheckIcon, GhostIcon, HammerIcon } from "./Icons";

interface ChainTimelineProps {
  attempts: readonly AttemptRecord[];
  activeIndex?: number;
  compact?: boolean;
}

function editLabel(attempt: AttemptRecord): string {
  if (!attempt.edit) return "탈출";
  if (attempt.edit.type === "platform") return "발판 설치";
  if (attempt.edit.type === "wall") return "벽 이동";
  return "문 개방";
}

export function ChainTimeline({ attempts, activeIndex, compact = false }: ChainTimelineProps) {
  if (attempts.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-surface-subtle px-4 py-3 text-sm text-muted-foreground">
        <GhostIcon className="size-5 text-ghost" />
        아직 남겨진 유령이 없습니다. 첫 흔적을 만들어 주세요.
      </div>
    );
  }

  return (
    <ol aria-label="도전 체인" className={`flex ${compact ? "gap-1 overflow-x-auto pb-1" : "flex-wrap items-center gap-2"}`}>
      {attempts.map((attempt, index) => {
        const active = activeIndex === index;
        return (
          <li key={`${attempt.player}-${index}`} className="flex shrink-0 items-center gap-2">
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                active
                  ? "border-primary bg-primary-soft text-primary"
                  : attempt.escaped
                    ? "border-success-muted bg-success-soft text-success"
                    : "border-border bg-surface-raised text-muted-foreground"
              }`}
            >
              <span className="grid size-6 place-items-center rounded-md bg-surface font-mono font-black">
                {attempt.escaped ? <CheckIcon className="size-4" /> : index + 1}
              </span>
              {!compact && (
                <span className="leading-tight">
                  <strong className="block max-w-24 truncate text-foreground">{attempt.player}</strong>
                  <span className="inline-flex items-center gap-1"><HammerIcon className="size-3" />{editLabel(attempt)}</span>
                </span>
              )}
            </div>
            {index < attempts.length - 1 && <ArrowRightIcon className="size-4 shrink-0 text-border-strong" />}
          </li>
        );
      })}
    </ol>
  );
}
