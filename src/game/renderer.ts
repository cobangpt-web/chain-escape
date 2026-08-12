import type {
  EditOperation,
  EditSlot,
  GameState,
  PlatformSlotId,
  PlayerState,
  Point,
  Rect,
  RuntimeLevel,
} from "./types";

export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 480;

export interface DrawSceneOptions {
  ghost?: PlayerState | null;
  editSlots?: readonly EditSlot[];
  highlightedSlot?: PlatformSlotId | null;
  previewEdit?: EditOperation | null;
  lastPosition?: Point | null;
  reducedMotion?: boolean;
  /** Animation clock in seconds. Defaults to performance.now() when available. */
  time?: number;
}

interface SceneTransform {
  scaleX: number;
  scaleY: number;
}

const COLORS = {
  voidTop: "#0b1114",
  voidBottom: "#171512",
  grid: "rgba(205, 181, 139, 0.075)",
  farBar: "rgba(193, 154, 101, 0.11)",
  solidTop: "#9b8870",
  solidFace: "#3c4746",
  solidDark: "#171d1e",
  platform: "#b9dfc2",
  platformEdge: "#f0ffd8",
  wall: "#667878",
  wallEdge: "#d2ddc4",
  door: "#202a29",
  doorEdge: "#d1a866",
  hazard: "#ff5168",
  hazardGlow: "rgba(255, 61, 96, 0.38)",
  exit: "#52f2bd",
  exitGlow: "rgba(82, 242, 189, 0.28)",
  prisoner: "#ff8a39",
  prisonerLight: "#ffd09a",
  prisonerDark: "#8c351d",
  ghost: "#f25be4",
  ghostLight: "#ffc1f7",
  slot: "#b8f0c5",
  slotUsed: "#697573",
  marker: "#ffe16b",
} as const;

let industrialBackground: HTMLImageElement | null = null;
let industrialBackgroundRequested = false;

function loadIndustrialBackground(): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  if (!industrialBackgroundRequested) {
    industrialBackgroundRequested = true;
    industrialBackground = new Image();
    industrialBackground.decoding = "async";
    industrialBackground.src = "/assets/prison-industrial-bg.png";
  }
  return industrialBackground;
}

export function drawScene(
  ctx: CanvasRenderingContext2D,
  level: RuntimeLevel,
  currentState: GameState,
  options: DrawSceneOptions = {},
): void {
  const transform = makeTransform(level);
  const time = options.time ?? nowSeconds();
  ctx.save();
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawBackground(ctx, level, transform);
  withWorld(ctx, transform, () => {
    drawHazards(ctx, level.hazards, time, options.reducedMotion === true);
    drawGoal(ctx, level.goal, time, options.reducedMotion === true);
    drawSolids(ctx, level.solids);
    drawPlatforms(ctx, level.oneWayPlatforms);
    if (level.door) drawDoor(ctx, level.door);
    drawMovableWall(ctx, level.movableWall);
    drawEditOverlay(ctx, level, options, time);
    if (options.lastPosition) drawLastPosition(ctx, options.lastPosition, level.cellSize);
    if (options.ghost) drawCharacter(ctx, options.ghost, COLORS.ghost, true, time, options.reducedMotion === true);
    drawCharacter(ctx, currentState.player, COLORS.prisoner, false, time, options.reducedMotion === true);
  });
  drawVignette(ctx);
  ctx.restore();
}

function makeTransform(level: RuntimeLevel): SceneTransform {
  return {
    scaleX: LOGICAL_WIDTH / Math.max(1, level.width),
    scaleY: LOGICAL_HEIGHT / Math.max(1, level.height),
  };
}

function withWorld(ctx: CanvasRenderingContext2D, transform: SceneTransform, draw: () => void): void {
  ctx.save();
  ctx.scale(transform.scaleX, transform.scaleY);
  draw();
  ctx.restore();
}

function nowSeconds(): number {
  return typeof performance === "undefined" ? 0 : performance.now() / 1000;
}

function drawBackground(ctx: CanvasRenderingContext2D, level: RuntimeLevel, transform: SceneTransform): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
  gradient.addColorStop(0, COLORS.voidTop);
  gradient.addColorStop(1, COLORS.voidBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const background = loadIndustrialBackground();
  if (background?.complete && background.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.drawImage(background, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    const shade = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    shade.addColorStop(0, "rgba(4, 8, 9, 0.25)");
    shade.addColorStop(0.56, "rgba(4, 8, 9, 0.08)");
    shade.addColorStop(1, "rgba(4, 8, 9, 0.68)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }

  const cellWidth = level.cellSize * transform.scaleX;
  const cellHeight = level.cellSize * transform.scaleY;
  ctx.fillStyle = COLORS.farBar;
  for (let x = cellWidth * 2; x < LOGICAL_WIDTH; x += cellWidth * 6) {
    ctx.fillRect(Math.round(x), 0, Math.max(2, cellWidth * 0.2), LOGICAL_HEIGHT);
  }

  ctx.beginPath();
  for (let x = 0; x <= LOGICAL_WIDTH + 0.5; x += cellWidth) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, LOGICAL_HEIGHT);
  }
  for (let y = 0; y <= LOGICAL_HEIGHT + 0.5; y += cellHeight) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(LOGICAL_WIDTH, Math.round(y) + 0.5);
  }
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.stroke();

  const floorGlow = ctx.createLinearGradient(0, LOGICAL_HEIGHT * 0.68, 0, LOGICAL_HEIGHT);
  floorGlow.addColorStop(0, "rgba(226, 170, 91, 0)");
  floorGlow.addColorStop(1, "rgba(226, 170, 91, 0.09)");
  ctx.fillStyle = floorGlow;
  ctx.fillRect(0, LOGICAL_HEIGHT * 0.68, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.32);
}

function drawSolids(ctx: CanvasRenderingContext2D, solids: readonly Rect[]): void {
  for (const rect of solids) drawBlock(ctx, rect, COLORS.solidFace, COLORS.solidTop, COLORS.solidDark);
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  face: string,
  top: string,
  edge: string,
): void {
  const bevel = Math.min(5, rect.height * 0.18);
  ctx.fillStyle = face;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.fillStyle = top;
  ctx.fillRect(rect.x, rect.y, rect.width, bevel);
  ctx.fillStyle = edge;
  ctx.fillRect(rect.x, rect.y + rect.height - 2, rect.width, 2);
  ctx.strokeStyle = "rgba(230, 216, 186, 0.24)";
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, Math.max(0, rect.width - 1), Math.max(0, rect.height - 1));

  ctx.strokeStyle = "rgba(11, 17, 18, 0.46)";
  for (let x = rect.x + 16; x < rect.x + rect.width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, rect.y + bevel);
    ctx.lineTo(x, rect.y + rect.height);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(218, 193, 151, 0.34)";
  for (const x of [rect.x + 6, rect.x + rect.width - 6]) {
    if (x > rect.x && x < rect.x + rect.width) {
      ctx.beginPath();
      ctx.arc(x, rect.y + Math.min(8, rect.height / 2), 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlatforms(ctx: CanvasRenderingContext2D, platforms: readonly Rect[]): void {
  for (const rect of platforms) {
    ctx.save();
    const deckHeight = Math.max(6, Math.min(9, rect.height));
    const plateGradient = ctx.createLinearGradient(0, rect.y, 0, rect.y + deckHeight + 14);
    plateGradient.addColorStop(0, "#d3c7a9");
    plateGradient.addColorStop(0.25, COLORS.platform);
    plateGradient.addColorStop(1, "#536260");
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = plateGradient;
    ctx.fillRect(rect.x, rect.y, rect.width, deckHeight + 12);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(15, 23, 23, 0.78)";
    for (let x = rect.x + 7; x < rect.x + rect.width - 2; x += 12) {
      ctx.fillRect(x, rect.y + 2, 3, deckHeight - 3);
    }
    ctx.fillStyle = "rgba(217, 191, 145, 0.55)";
    ctx.fillRect(rect.x, rect.y, rect.width, 2);
    ctx.strokeStyle = COLORS.platformEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, deckHeight - 1);
    ctx.strokeStyle = "rgba(13, 20, 20, 0.8)";
    ctx.lineWidth = 2;
    for (const x of [rect.x + 8, rect.x + rect.width - 8]) {
      ctx.beginPath();
      ctx.moveTo(x, rect.y + deckHeight + 1);
      ctx.lineTo(x - 4, rect.y + deckHeight + 12);
      ctx.stroke();
    }
    ctx.fillStyle = "#d5b36c";
    for (const x of [rect.x + 5, rect.x + rect.width - 5]) {
      ctx.beginPath();
      ctx.arc(x, rect.y + 4, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawDoor(ctx: CanvasRenderingContext2D, door: Rect): void {
  ctx.save();
  ctx.fillStyle = "rgba(5, 8, 8, 0.78)";
  ctx.fillRect(door.x - 4, door.y - 4, door.width + 8, door.height + 4);
  ctx.fillStyle = COLORS.door;
  ctx.fillRect(door.x, door.y, door.width, door.height);
  ctx.fillStyle = "rgba(213, 183, 125, 0.12)";
  ctx.fillRect(door.x + 3, door.y + 4, door.width - 6, 8);
  ctx.strokeStyle = COLORS.doorEdge;
  ctx.lineWidth = 3;
  ctx.strokeRect(door.x + 1, door.y + 1, door.width - 2, door.height - 2);
  ctx.strokeStyle = "rgba(223, 211, 177, 0.64)";
  ctx.lineWidth = 2;
  for (let x = door.x + 7; x < door.x + door.width; x += 10) {
    ctx.beginPath();
    ctx.moveTo(x, door.y + 4);
    ctx.lineTo(x, door.y + door.height - 4);
    ctx.stroke();
  }
  ctx.fillStyle = "#a26f38";
  ctx.fillRect(door.x - 5, door.y + 9, 5, 13);
  ctx.fillRect(door.x - 5, door.y + door.height - 22, 5, 13);
  ctx.fillStyle = "#d8bc7b";
  ctx.beginPath();
  ctx.arc(door.x + door.width / 2, door.y + 10, 2, 0, Math.PI * 2);
  ctx.fill();
  drawLock(ctx, door.x + door.width / 2, door.y + door.height * 0.5);
  ctx.restore();
}

function drawLock(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.strokeStyle = "#ffc75b";
  ctx.fillStyle = "#a95823";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y - 5, 7, Math.PI, 0);
  ctx.stroke();
  ctx.fillRect(x - 8, y - 5, 16, 14);
  ctx.fillStyle = "#ffd986";
  ctx.fillRect(x - 1.5, y, 3, 6);
}

function drawMovableWall(ctx: CanvasRenderingContext2D, wall: Rect): void {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.52)";
  ctx.shadowBlur = 12;
  drawBlock(ctx, wall, "#4c5b5b", COLORS.wallEdge, COLORS.solidDark);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(218, 202, 159, 0.76)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(wall.x + 4, wall.y + 4, wall.width - 8, wall.height - 8);
  const midY = wall.y + wall.height / 2;
  ctx.beginPath();
  ctx.moveTo(wall.x + 8, midY);
  ctx.lineTo(wall.x + wall.width - 8, midY);
  ctx.moveTo(wall.x + 8, midY);
  ctx.lineTo(wall.x + 14, midY - 5);
  ctx.moveTo(wall.x + 8, midY);
  ctx.lineTo(wall.x + 14, midY + 5);
  ctx.moveTo(wall.x + wall.width - 8, midY);
  ctx.lineTo(wall.x + wall.width - 14, midY - 5);
  ctx.moveTo(wall.x + wall.width - 8, midY);
  ctx.lineTo(wall.x + wall.width - 14, midY + 5);
  ctx.stroke();
  ctx.fillStyle = "#d6ad60";
  for (const point of [
    [wall.x + 7, wall.y + 7],
    [wall.x + wall.width - 7, wall.y + 7],
    [wall.x + 7, wall.y + wall.height - 7],
    [wall.x + wall.width - 7, wall.y + wall.height - 7],
  ]) {
    ctx.beginPath();
    ctx.arc(point[0], point[1], 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(31, 42, 41, 0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(wall.x - 7, wall.y - 3);
  ctx.lineTo(wall.x + wall.width + 7, wall.y - 3);
  ctx.moveTo(wall.x - 7, wall.y + wall.height + 3);
  ctx.lineTo(wall.x + wall.width + 7, wall.y + wall.height + 3);
  ctx.stroke();
  ctx.restore();
}

function drawHazards(
  ctx: CanvasRenderingContext2D,
  hazards: readonly Rect[],
  time: number,
  reducedMotion: boolean,
): void {
  const pulse = reducedMotion ? 0.55 : 0.45 + Math.sin(time * 7) * 0.12;
  for (const hazard of hazards) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 10, 10, 0.86)";
    ctx.fillRect(hazard.x, hazard.y + 6, hazard.width, Math.max(8, hazard.height - 6));
    ctx.fillStyle = "rgba(205, 167, 90, 0.68)";
    for (let x = hazard.x - hazard.height; x < hazard.x + hazard.width; x += 16) {
      ctx.save();
      ctx.translate(x, hazard.y + 4);
      ctx.rotate(-0.58);
      ctx.fillRect(0, 0, 5, Math.max(4, hazard.height * 0.6));
      ctx.restore();
    }
    ctx.shadowColor = COLORS.hazardGlow;
    ctx.shadowBlur = 7;
    ctx.fillStyle = "#cf4d42";
    ctx.globalAlpha = 0.78 + pulse * 0.14;
    const tooth = Math.max(6, Math.min(14, hazard.width / 4));
    const baseY = hazard.y + hazard.height;
    ctx.beginPath();
    ctx.moveTo(hazard.x, baseY);
    for (let x = hazard.x; x < hazard.x + hazard.width; x += tooth) {
      ctx.lineTo(Math.min(x + tooth / 2, hazard.x + hazard.width), hazard.y);
      ctx.lineTo(Math.min(x + tooth, hazard.x + hazard.width), baseY);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#f1c77b";
    for (let x = hazard.x + 8; x < hazard.x + hazard.width; x += 20) {
      ctx.beginPath();
      ctx.arc(x, hazard.y + hazard.height - 3, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawGoal(ctx: CanvasRenderingContext2D, goal: Rect, time: number, reducedMotion: boolean): void {
  const pulse = reducedMotion ? 0 : Math.sin(time * 4) * 0.08;
  ctx.save();
  ctx.shadowColor = "rgba(231, 183, 91, 0.3)";
  ctx.shadowBlur = 14;
  ctx.globalAlpha = 0.88 + pulse;
  const gradient = ctx.createLinearGradient(goal.x, goal.y, goal.x + goal.width, goal.y);
  gradient.addColorStop(0, "rgba(244, 204, 115, 0.04)");
  gradient.addColorStop(0.5, "rgba(244, 204, 115, 0.42)");
  gradient.addColorStop(1, "rgba(244, 204, 115, 0.04)");
  ctx.fillStyle = gradient;
  ctx.fillRect(goal.x, goal.y, goal.width, goal.height);
  ctx.strokeStyle = "#e8c674";
  ctx.lineWidth = 3;
  ctx.strokeRect(goal.x + 1.5, goal.y + 1.5, goal.width - 3, goal.height - 3);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#f2d38b";
  ctx.font = "700 9px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EXIT", goal.x + goal.width / 2, goal.y + 12);
  ctx.beginPath();
  ctx.moveTo(goal.x + goal.width * 0.32, goal.y + goal.height * 0.6);
  ctx.lineTo(goal.x + goal.width * 0.68, goal.y + goal.height * 0.6);
  ctx.lineTo(goal.x + goal.width * 0.56, goal.y + goal.height * 0.48);
  ctx.moveTo(goal.x + goal.width * 0.68, goal.y + goal.height * 0.6);
  ctx.lineTo(goal.x + goal.width * 0.56, goal.y + goal.height * 0.72);
  ctx.stroke();
  ctx.fillStyle = "#875433";
  ctx.fillRect(goal.x - 4, goal.y + 4, 4, goal.height - 8);
  ctx.fillRect(goal.x + goal.width, goal.y + 4, 4, goal.height - 8);
  ctx.restore();
}

function drawEditOverlay(
  ctx: CanvasRenderingContext2D,
  level: RuntimeLevel,
  options: DrawSceneOptions,
  time: number,
): void {
  if (options.editSlots) {
    const used = new Set(level.edits.filter((edit) => edit.type === "platform").map((edit) => edit.slot));
    for (const slot of options.editSlots) {
      drawSlot(ctx, slot, level.cellSize, used.has(slot.id), options.highlightedSlot === slot.id, time, options.reducedMotion === true);
    }
  }
  if (options.previewEdit) {
    drawEditPreview(ctx, level, options.previewEdit, options.editSlots, time, options.reducedMotion === true);
  }
}

function drawSlot(
  ctx: CanvasRenderingContext2D,
  slot: EditSlot,
  size: number,
  used: boolean,
  highlighted: boolean,
  time: number,
  reducedMotion: boolean,
): void {
  const x = slot.cell.x * size;
  const y = slot.cell.y * size;
  const inset = highlighted && !reducedMotion ? 2 + Math.sin(time * 6) * 1.5 : 3;
  ctx.save();
  ctx.globalAlpha = used ? 0.35 : highlighted ? 1 : 0.72;
  ctx.strokeStyle = used ? COLORS.slotUsed : COLORS.slot;
  ctx.fillStyle = used ? "rgba(82, 112, 118, 0.08)" : "rgba(100, 243, 210, 0.08)";
  ctx.lineWidth = highlighted ? 3 : 1.5;
  ctx.setLineDash(used ? [3, 5] : [7, 4]);
  ctx.fillRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
  ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
  ctx.setLineDash([]);
  if (highlighted && !used) {
    ctx.fillStyle = COLORS.slot;
    ctx.fillRect(x + size / 2 - 5, y + size / 2 - 1, 10, 2);
    ctx.fillRect(x + size / 2 - 1, y + size / 2 - 5, 2, 10);
  }
  ctx.restore();
}

function drawEditPreview(
  ctx: CanvasRenderingContext2D,
  level: RuntimeLevel,
  edit: EditOperation,
  editSlots: readonly EditSlot[] | undefined,
  time: number,
  reducedMotion: boolean,
): void {
  ctx.save();
  ctx.globalAlpha = reducedMotion ? 0.7 : 0.62 + Math.sin(time * 7) * 0.12;
  ctx.shadowColor = COLORS.slot;
  ctx.shadowBlur = 16;
  if (edit.type === "platform") {
    const slot = editSlots?.find((candidate) => candidate.id === edit.slot) ?? fallbackPlatformSlot(edit.slot);
    if (slot) drawPreviewBlock(ctx, slot.cell.x * level.cellSize, slot.cell.y * level.cellSize, level.cellSize, level.cellSize);
  } else if (edit.type === "wall") {
    const wall = level.movableWall;
    drawPreviewBlock(ctx, wall.x + edit.direction * level.cellSize, wall.y, wall.width, wall.height);
  } else if (level.door) {
    ctx.strokeStyle = COLORS.slot;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(level.door.x + 3, level.door.y + 3, level.door.width - 6, level.door.height - 6);
    ctx.beginPath();
    ctx.moveTo(level.door.x + 7, level.door.y + 7);
    ctx.lineTo(level.door.x + level.door.width - 7, level.door.y + level.door.height - 7);
    ctx.moveTo(level.door.x + level.door.width - 7, level.door.y + 7);
    ctx.lineTo(level.door.x + 7, level.door.y + level.door.height - 7);
    ctx.stroke();
  }
  ctx.restore();
}

function fallbackPlatformSlot(id: PlatformSlotId): EditSlot {
  const cells: Record<PlatformSlotId, Point> = {
    "gap-left": { x: 6, y: 11 },
    "gap-middle": { x: 7, y: 10 },
    "gap-right": { x: 8, y: 11 },
    "landing-low": { x: 12, y: 12 },
    "landing-high": { x: 13, y: 9 },
    "door-step": { x: 21, y: 12 },
    "upper-left": { x: 17, y: 7 },
    "upper-right": { x: 20, y: 6 },
    "safety-net": { x: 24, y: 11 },
  };
  return { id, cell: cells[id], label: id, hint: "" };
}

function drawPreviewBlock(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
  ctx.fillStyle = "rgba(100, 243, 210, 0.24)";
  ctx.strokeStyle = COLORS.slot;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.fillRect(x + 2, y + 2, width - 4, height - 4);
  ctx.strokeRect(x + 2, y + 2, width - 4, height - 4);
  ctx.setLineDash([]);
}

function drawLastPosition(ctx: CanvasRenderingContext2D, point: Point, cellSize: number): void {
  const radius = Math.max(8, cellSize * 0.32);
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.strokeStyle = COLORS.marker;
  ctx.fillStyle = "rgba(255, 225, 107, 0.12)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-radius - 4, 0);
  ctx.lineTo(-radius / 2, 0);
  ctx.moveTo(radius / 2, 0);
  ctx.lineTo(radius + 4, 0);
  ctx.moveTo(0, -radius - 4);
  ctx.lineTo(0, -radius / 2);
  ctx.moveTo(0, radius / 2);
  ctx.lineTo(0, radius + 4);
  ctx.stroke();
  ctx.restore();
}

function drawCharacter(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  color: string,
  ghost: boolean,
  time: number,
  reducedMotion: boolean,
): void {
  if (player.respawnTicks > 0 && !reducedMotion && Math.floor(player.respawnTicks / 3) % 2 === 0) return;
  const moving = Math.abs(player.vx) > 0.15;
  const bob = reducedMotion || !player.onGround || !moving ? 0 : Math.sin(time * 14) * 1.4;
  const lean = player.onGround ? Math.max(-0.1, Math.min(0.1, player.vx * 0.012)) : player.vy * 0.006;
  const cx = player.x + player.width / 2;
  const cy = player.y + player.height / 2 + bob;
  ctx.save();
  ctx.globalAlpha = ghost ? 0.52 : player.respawnTicks > 0 ? 0.62 : 1;
  ctx.translate(cx, cy);
  ctx.rotate(lean);
  ctx.shadowColor = ghost ? "rgba(242, 91, 228, 0.48)" : "rgba(255, 138, 57, 0.32)";
  ctx.shadowBlur = ghost ? 14 : 8;
  ctx.fillStyle = color;
  roundRect(ctx, -player.width / 2, -player.height / 2, player.width, player.height, Math.min(7, player.width * 0.25));
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = ghost ? COLORS.ghostLight : COLORS.prisonerLight;
  const eyeY = -player.height * 0.18;
  const eyeX = player.width * 0.2 * player.facing;
  ctx.fillRect(eyeX - 2, eyeY - 1, 4, 3);
  ctx.fillStyle = ghost ? COLORS.ghost : COLORS.prisonerDark;
  ctx.fillRect(-player.width * 0.28, -player.height * 0.02, player.width * 0.56, 3);
  ctx.fillRect(-player.width * 0.28, player.height * 0.16, player.width * 0.56, 3);
  if (ghost) {
    ctx.strokeStyle = COLORS.ghostLight;
    ctx.lineWidth = 1;
    ctx.strokeRect(-player.width / 2 + 0.5, -player.height / 2 + 0.5, player.width - 1, player.height - 1);
  }
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawVignette(ctx: CanvasRenderingContext2D): void {
  const vignette = ctx.createRadialGradient(
    LOGICAL_WIDTH / 2,
    LOGICAL_HEIGHT / 2,
    LOGICAL_HEIGHT * 0.18,
    LOGICAL_WIDTH / 2,
    LOGICAL_HEIGHT / 2,
    LOGICAL_WIDTH * 0.62,
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 8, 13, 0.42)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
}
