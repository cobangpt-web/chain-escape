import { INPUT_JUMP, INPUT_LEFT, INPUT_RIGHT } from "./types";

type Action = "left" | "right" | "jump";

const KEY_TO_ACTION: Readonly<Record<string, Action>> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "jump",
  KeyW: "jump",
  Space: "jump",
};

const ACTION_MASK: Readonly<Record<Action, number>> = {
  left: INPUT_LEFT,
  right: INPUT_RIGHT,
  jump: INPUT_JUMP,
};

export class InputController {
  private readonly sources = new Map<Action, Set<string>>([
    ["left", new Set()],
    ["right", new Set()],
    ["jump", new Set()],
  ]);

  private active = false;
  private readonly onKeyDown = (event: KeyboardEvent) => {
    const action = KEY_TO_ACTION[event.code];
    if (!action || !this.active) return;
    if (event.cancelable) event.preventDefault();
    this.sources.get(action)!.add(`key:${event.code}`);
  };

  private readonly onKeyUp = (event: KeyboardEvent) => {
    const action = KEY_TO_ACTION[event.code];
    if (!action) return;
    if (this.active && event.cancelable) event.preventDefault();
    this.sources.get(action)!.delete(`key:${event.code}`);
  };

  private readonly onBlur = () => this.clear();

  constructor() {
    window.addEventListener("keydown", this.onKeyDown, { passive: false });
    window.addEventListener("keyup", this.onKeyUp, { passive: false });
    window.addEventListener("blur", this.onBlur);
  }

  setActive(active: boolean) {
    this.active = active;
    if (!active) this.clear();
  }

  setTouch(action: Action, pressed: boolean) {
    const set = this.sources.get(action)!;
    if (pressed) set.add("touch");
    else set.delete("touch");
  }

  getMask(): number {
    let mask = 0;
    for (const [action, sources] of this.sources) {
      if (sources.size > 0) mask |= ACTION_MASK[action];
    }
    return mask;
  }

  clear() {
    for (const sources of this.sources.values()) sources.clear();
  }

  destroy() {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
  }
}
