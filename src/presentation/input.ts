import type { InputState } from "../contracts";
import { createEmptyInput } from "../simulation";

/** Controls the first-run hints watch for. */
export type Control = "steer" | "gas" | "drift" | "nitro";

export interface MenuPress { confirm: boolean; back: boolean }

const DEAD_ZONE = 0.15;

export class InputController {
  /** Set by the app: holds the throttle open for one-thumb touch driving. Brake overrides it. */
  autoAccelerate = false;
  private used = new Set<Control>();
  private pad = { steer: 0, throttle: 0, brake: 0, handbrake: 0, nitro: 0 };
  private padHeld: boolean[] = [];
  private keys = new Set<string>();
  private touch = {
    throttle: 0,
    brake: 0,
    handbrake: 0,
    steer: 0,
    moveForward: 0,
    moveRight: 0,
    jog: false,
    nitro: 0
  };
  private pending = {
    interact: false,
    cameraCycle: false,
    pause: false,
    capture: false,
    firearmToggle: false,
    firearmFire: false,
    firearmHolster: false,
    gesture: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0
  };
  private framingHeld = false;
  private firearmAimHeld = false;
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundContext: (e: MouseEvent) => void;

  constructor(private target: HTMLElement) {
    window.addEventListener("blur", this.clearHeld);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.boundKeyDown = (e) => this.onKeyDown(e);
    this.boundKeyUp = (e) => this.onKeyUp(e);
    this.boundPointerDown = (e) => this.onPointerDown(e);
    this.boundPointerMove = (e) => this.onPointerMove(e);
    this.boundPointerUp = () => this.onPointerUp();
    this.boundWheel = (e) => {
      this.pending.zoomDelta += e.deltaY * 0.002;
    };
    this.boundContext = (e) => e.preventDefault();

    window.addEventListener("keydown", this.boundKeyDown);
    window.addEventListener("keyup", this.boundKeyUp);
    target.addEventListener("pointerdown", this.boundPointerDown);
    window.addEventListener("pointermove", this.boundPointerMove);
    window.addEventListener("pointerup", this.boundPointerUp);
    target.addEventListener("wheel", this.boundWheel, { passive: true });
    target.addEventListener("contextmenu", this.boundContext);
  }

  public clearHeld = (): void => {
    this.keys.clear();
    this.onPointerUp();
    this.setTouchControl({ throttle: 0, brake: 0, steer: 0, handbrake: 0, moveForward: 0, moveRight: 0, nitro: 0 });
    this.pad = { steer: 0, throttle: 0, brake: 0, handbrake: 0, nitro: 0 };
    this.consume();
    this.used.clear();
  };

  private isGameplayBlocked(): boolean {
    return false;
  }

  takePause(): boolean {
    const pressed = this.pending.pause;
    if (pressed) this.clearHeld();
    return pressed;
  }

  /** Reads the first connected gamepad once per rendered frame and reports menu presses. */
  poll(): MenuPress {
    const press: MenuPress = { confirm: false, back: false };
    const gamepad = typeof navigator === "undefined" ? null
      : Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
    if (!gamepad) {
      if (this.padHeld.length) {
        this.padHeld = [];
        this.pad = { steer: 0, throttle: 0, brake: 0, handbrake: 0, nitro: 0 };
      }
      return press;
    }
    const value = (i: number) => gamepad.buttons[i]?.value ?? 0;
    const held = gamepad.buttons.map((b) => b.pressed);
    const hit = (i: number) => Boolean(held[i] && !this.padHeld[i]);
    const x = gamepad.axes[0] ?? 0;
    const stick = Math.abs(x) < DEAD_ZONE ? 0 : x;
    this.pad = {
      // Stick right is positive, steering left is positive.
      steer: held[14] ? 1 : held[15] ? -1 : -stick,
      throttle: Math.max(value(7), value(12)),
      brake: Math.max(value(6), value(13)),
      handbrake: value(0),
      nitro: Math.max(value(1), value(5))
    };
    if (hit(2)) this.pending.interact = true;
    if (hit(3)) this.pending.cameraCycle = true;
    if (hit(9)) this.pending.pause = true;
    press.confirm = hit(0) || hit(9);
    press.back = hit(1);
    this.padHeld = held;
    return press;
  }

  /** Controls the player has used since the last call. */
  takeUsed(): Control[] {
    const out = [...this.used];
    this.used.clear();
    return out;
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    const target = e.target as HTMLElement | null;
    if (target?.matches("input,select,textarea") && code !== "Escape") return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
      e.preventDefault();
    }
    if ((code === "Enter" || code === "NumpadEnter") && !target?.closest(".modal-card, .title-screen, .result-screen, .scene-controls, button, a, input, select, textarea")) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (e.repeat) return;
    if (code === "KeyE") this.pending.interact = true;
    if ((code === "Enter" || code === "NumpadEnter") && !this.isGameplayBlocked() && !target?.closest(".modal-card, .title-screen, .result-screen, .scene-controls, button, a, input, select, textarea")) {
      this.pending.interact = true;
      this.pending.capture = true;
    }
    if (code === "KeyC") this.pending.cameraCycle = true;
    if (code === "Escape") this.pending.pause = true;
    if (code === "KeyG") this.pending.gesture = true;
    if (code === "KeyF") this.pending.firearmToggle = true;
    if (code === "KeyH") this.pending.firearmHolster = true;
    if (code === "KeyX") this.pending.capture = true;
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onPointerDown(e: PointerEvent): void {
    if ((e.target as HTMLElement)?.closest("button, input, select, .modal-card, .result-screen, .touch-controls")) return;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (e.button === 2) {
      this.framingHeld = true;
      this.firearmAimHeld = true;
      return;
    }
    if (this.framingHeld && e.button === 0) {
      this.pending.capture = true;
      this.pending.firearmFire = true;
      return;
    }
    this.dragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.dragging && !this.framingHeld) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pending.lookDeltaX += dx;
    this.pending.lookDeltaY += dy;
  }

  private onPointerUp(): void {
    this.dragging = false;
    this.framingHeld = false;
    this.firearmAimHeld = false;
  }

  setTouchControl(partial: Partial<typeof this.touch>): void {
    Object.assign(this.touch, partial);
  }

  triggerAction(name: "interact" | "cameraCycle" | "pause" | "gesture" | "capture" | "firearmToggle" | "firearmFire" | "firearmHolster"): void {
    this.pending[name] = true;
  }

  setAimHeld(held: boolean): void {
    this.framingHeld = held;
    this.firearmAimHeld = held;
  }

  consume(): InputState {
    const inp = createEmptyInput();
    const w = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const s = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const a = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const d = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const space = this.keys.has("Space");
    const shift = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");

    const gas = Math.max(w ? 1 : 0, this.touch.throttle, this.pad.throttle);
    const brake = Math.max(s ? 1 : 0, this.touch.brake, this.pad.brake);
    const throttle = Math.max(gas, this.autoAccelerate && brake === 0 ? 1 : 0);
    const clampAxis = (v: number) => Math.max(-1, Math.min(1, v));

    inp.moveForward = clampAxis(this.touch.moveForward + throttle - brake);
    inp.moveRight = clampAxis((d ? 1 : 0) - (a ? 1 : 0) + this.touch.moveRight - this.touch.steer - this.pad.steer);
    inp.throttle = throttle;
    inp.brake = brake;
    inp.handbrake = Math.max(space ? 1 : 0, this.touch.handbrake, this.pad.handbrake);
    inp.steer = clampAxis((a ? 1 : 0) - (d ? 1 : 0) + this.touch.steer + this.pad.steer);
    // Shift is nitro at the wheel and jog on foot; the simulation knows which one applies.
    inp.jog = shift || this.touch.jog || this.pad.nitro > 0.5;
    inp.nitro = shift ? 1 : Math.max(this.touch.nitro, this.pad.nitro);

    if (Math.abs(inp.steer) > 0.2) this.used.add("steer");
    if (gas > 0.2) this.used.add("gas");
    if (inp.handbrake > 0.2) this.used.add("drift");
    if (inp.nitro > 0.2) this.used.add("nitro");

    inp.interactPressed = this.pending.interact;
    inp.cameraCyclePressed = this.pending.cameraCycle;
    inp.pausePressed = this.pending.pause;
    inp.capturePressed = this.pending.capture;
    inp.firearmTogglePressed = this.pending.firearmToggle;
    inp.firearmFirePressed = this.pending.firearmFire;
    inp.firearmHolsterPressed = this.pending.firearmHolster;
    inp.gesturePressed = this.pending.gesture;
    inp.lookDeltaX = this.pending.lookDeltaX;
    inp.lookDeltaY = this.pending.lookDeltaY;
    inp.zoomDelta = this.pending.zoomDelta;
    inp.framingHeld = this.framingHeld;
    inp.firearmAimHeld = this.firearmAimHeld;

    this.pending.interact = false;
    this.pending.cameraCycle = false;
    this.pending.pause = false;
    this.pending.capture = false;
    this.pending.firearmToggle = false;
    this.pending.firearmFire = false;
    this.pending.firearmHolster = false;
    this.pending.gesture = false;
    this.pending.lookDeltaX = 0;
    this.pending.lookDeltaY = 0;
    this.pending.zoomDelta = 0;

    return inp;
  }

  private onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") this.clearHeld();
  };

  dispose(): void {
    window.removeEventListener("blur", this.clearHeld);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("keydown", this.boundKeyDown);
    window.removeEventListener("keyup", this.boundKeyUp);
    this.target.removeEventListener("pointerdown", this.boundPointerDown);
    window.removeEventListener("pointermove", this.boundPointerMove);
    window.removeEventListener("pointerup", this.boundPointerUp);
    this.target.removeEventListener("wheel", this.boundWheel);
    this.target.removeEventListener("contextmenu", this.boundContext);
  }
}
