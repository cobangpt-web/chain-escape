import type { PointerEvent as ReactPointerEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon, UpIcon } from "./Icons";

export type TouchAction = "left" | "right" | "jump";

interface TouchControlsProps {
  disabled?: boolean;
  onChange: (action: TouchAction, pressed: boolean) => void;
}

export function TouchControls({ disabled = false, onChange }: TouchControlsProps) {
  const bind = (action: TouchAction) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      onChange(action, true);
    },
    onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      onChange(action, false);
    },
    onPointerCancel: () => onChange(action, false),
    onLostPointerCapture: () => onChange(action, false),
  });

  return (
    <div className="touch-controls pointer-events-none absolute inset-x-3 bottom-3 z-20 flex items-end justify-between md:hidden" aria-label="터치 조작">
      <div className="pointer-events-auto flex gap-2">
        <button disabled={disabled} className="touch-key" aria-label="왼쪽 이동" {...bind("left")}><ChevronLeftIcon className="size-7" /></button>
        <button disabled={disabled} className="touch-key" aria-label="오른쪽 이동" {...bind("right")}><ChevronRightIcon className="size-7" /></button>
      </div>
      <button disabled={disabled} className="touch-key touch-key-jump pointer-events-auto" aria-label="점프" {...bind("jump")}>
        <UpIcon className="size-7" /><span>점프</span>
      </button>
    </div>
  );
}
