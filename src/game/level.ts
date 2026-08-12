import type { EditOperation, EditSlot, Rect, RuntimeLevel } from "./types";

const CELL = 32;

export const EDIT_SLOTS: readonly EditSlot[] = [
  { id: "gap-left", cell: { x: 5, y: 12 }, label: "첫 틈 왼쪽", hint: "도약 거리를 줄여 줍니다" },
  { id: "gap-middle", cell: { x: 6, y: 11 }, label: "첫 틈 중앙", hint: "안전한 중간 착지점" },
  { id: "gap-right", cell: { x: 7, y: 12 }, label: "첫 틈 오른쪽", hint: "실패해도 바닥에 닿기 쉽습니다" },
  { id: "landing-low", cell: { x: 12, y: 12 }, label: "낮은 착지대", hint: "첫 계단 진입을 쉽게 만듭니다" },
  { id: "landing-high", cell: { x: 13, y: 9 }, label: "높은 착지대", hint: "중앙 구간을 단축합니다" },
  { id: "door-step", cell: { x: 21, y: 12 }, label: "문 앞 발판", hint: "봉쇄 앞에서 다시 점프할 수 있습니다" },
  { id: "upper-left", cell: { x: 17, y: 7 }, label: "상부 왼쪽", hint: "숙련자용 지름길의 첫 발판" },
  { id: "upper-right", cell: { x: 20, y: 6 }, label: "상부 오른쪽", hint: "높은 우회로를 이어 줍니다" },
  { id: "safety-net", cell: { x: 24, y: 11 }, label: "봉쇄 뒤 안전망", hint: "이동 벽 착지 실패를 받아 줍니다" },
] as const;

const PLATFORM_IDS = new Set(EDIT_SLOTS.map((slot) => slot.id));

function editKey(edit: EditOperation): string {
  if (edit.type === "wall") return "wall:climb-wall";
  return `${edit.type}:${edit.slot}`;
}

function isKnownEdit(edit: EditOperation): boolean {
  if (edit.type === "platform") return PLATFORM_IDS.has(edit.slot);
  if (edit.type === "wall") return edit.slot === "climb-wall" && edit.direction === -1;
  return edit.type === "door" && edit.slot === "exit-door";
}

export function validateEdit(existing: readonly EditOperation[], next: EditOperation): boolean {
  if (!isKnownEdit(next)) return false;
  const nextKey = editKey(next);
  return !existing.some((edit) => editKey(edit) === nextKey);
}

export function getAvailableEdits(existing: readonly EditOperation[]): EditOperation[] {
  const candidates: EditOperation[] = [
    ...EDIT_SLOTS.map((slot): EditOperation => ({ type: "platform", slot: slot.id })),
    { type: "wall", slot: "climb-wall", direction: -1 },
    { type: "door", slot: "exit-door" },
  ];
  return candidates.filter((candidate) => validateEdit(existing, candidate));
}

function platformRect(slot: EditSlot): Rect {
  return {
    x: slot.cell.x * CELL,
    y: slot.cell.y * CELL,
    width: CELL,
    height: 8,
  };
}

export function createRuntimeLevel(edits: readonly EditOperation[]): RuntimeLevel {
  const accepted: EditOperation[] = [];
  for (const edit of edits) {
    if (!validateEdit(accepted, edit)) {
      throw new Error(`Invalid or repeated prison edit: ${editKey(edit)}`);
    }
    accepted.push(edit.type === "wall" ? { ...edit } : { ...edit });
  }

  const platformEdits = accepted.filter(
    (edit): edit is Extract<EditOperation, { type: "platform" }> => edit.type === "platform",
  );
  const wallEdit = accepted.find(
    (edit): edit is Extract<EditOperation, { type: "wall" }> => edit.type === "wall",
  );
  const doorOpen = accepted.some((edit) => edit.type === "door");

  const movableWall: Rect = {
    x: 800 + (wallEdit?.direction ?? 0) * CELL,
    y: 288,
    width: CELL,
    height: CELL,
  };

  return {
    id: "cellblock-a",
    width: 960,
    height: 480,
    cellSize: CELL,
    spawn: { x: 64, y: 386 },
    solids: [
      { x: 0, y: 0, width: 960, height: CELL },
      { x: 0, y: CELL, width: CELL, height: 384 },
      { x: 0, y: 416, width: 160, height: 64 },
      { x: 256, y: 416, width: 704, height: 64 },
      { x: 320, y: 384, width: 64, height: 32 },
      { x: 448, y: 368, width: 64, height: 48 },
    ],
    oneWayPlatforms: [
      { x: 352, y: 352, width: 96, height: 8 },
      { x: 480, y: 336, width: 96, height: 8 },
      { x: 608, y: 352, width: 96, height: 8 },
      ...platformEdits.map((edit) => platformRect(EDIT_SLOTS.find((slot) => slot.id === edit.slot)!)),
    ],
    hazards: [
      { x: 160, y: 448, width: 96, height: 32 },
      { x: 544, y: 400, width: 64, height: 16 },
    ],
    goal: { x: 896, y: 352, width: 32, height: 64 },
    door: doorOpen
      ? null
      : wallEdit
        ? { x: 736, y: 320, width: 32, height: 96 }
        : { x: 736, y: 240, width: 32, height: 176 },
    movableWall,
    edits: accepted,
  };
}
