import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { EditOperation, EditSlot, GameState, PlatformSlotId, PlayerState, Point, RuntimeLevel } from "../game/types";
import { drawScene, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../game/renderer";

interface GameCanvasProps {
  levelRef: MutableRefObject<RuntimeLevel>;
  stateRef: MutableRefObject<GameState>;
  ghostRef?: MutableRefObject<PlayerState | null>;
  editSlots?: readonly EditSlot[];
  highlightedSlot?: PlatformSlotId | null;
  previewEdit?: EditOperation | null;
  lastPosition?: Point | null;
  className?: string;
}

export function GameCanvas({
  levelRef,
  stateRef,
  ghostRef,
  editSlots,
  highlightedSlot,
  previewEdit,
  lastPosition,
  className = "",
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const optionsRef = useRef({ editSlots, highlightedSlot, previewEdit, lastPosition });
  optionsRef.current = { editSlots, highlightedSlot, previewEdit, lastPosition };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    let animationFrame = 0;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const frame = (time: number) => {
      const scaleX = canvas.width / LOGICAL_WIDTH;
      const scaleY = canvas.height / LOGICAL_HEIGHT;
      context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      drawScene(context, levelRef.current, stateRef.current, {
        ghost: ghostRef?.current ?? null,
        ...optionsRef.current,
        reducedMotion,
        time: time / 1000,
      });
      animationFrame = window.requestAnimationFrame(frame);
    };
    animationFrame = window.requestAnimationFrame(frame);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(animationFrame);
    };
  }, [ghostRef, levelRef, stateRef]);

  return (
    <canvas
      ref={canvasRef}
      width={LOGICAL_WIDTH}
      height={LOGICAL_HEIGHT}
      className={`block aspect-2/1 h-auto w-full bg-background ${className}`}
      role="img"
      aria-label="감옥 탈출 게임 화면. 주황색 죄수를 움직여 오른쪽 출구에 도착하세요."
    />
  );
}
