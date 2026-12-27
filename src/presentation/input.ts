import type { InputState } from "../contracts";
import { createEmptyInput } from "../simulation";

export class InputController {
  private keys = new Set<string>();
  private touch = {
    throttle: 0,
    brake: 0,
    handbrake: 0,
    steer: 0,
    moveForward: 0,
    moveRight: 0,
    jog: false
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
    this.setTouchControl({ throttle: 0, brake: 0, steer: 0, handbrake: 0, moveForward: 0, moveRight: 0 });
    this.consume();
  };

  private isGameplayBlocked(): boolean {
    return false;
  }

  takePause(): boolean {
    const pressed = this.pending.pause;
    if (pressed) this.clearHeld();
    return pressed;
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    const target = e.target as HTMLElement | null;
    if (target?.matches("input,select,textarea") && code !== "Escape") return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
      e.preventDefault();
    }
    if ((code === "Enter" || code === "NumpadEnter") && !target?.closest(".modal-card, .title-screen, .scene-controls, button, a, input, select, textarea")) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (e.repeat) return;
    if (code === "KeyE") this.pending.interact = true;
    if ((code === "Enter" || code === "NumpadEnter") && !this.isGameplayBlocked() && !target?.closest(".modal-card, .title-screen, .scene-controls, button, a, input, select, textarea")) {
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
    if ((e.target as HTMLElement)?.closest("button, input, select, .modal-card, .touch-controls")) return;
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

    inp.moveForward = Math.max(-1, Math.min(1, (w ? 1 : 0) - (s ? 1 : 0) + this.touch.moveForward + this.touch.throttle - this.touch.brake));
    inp.moveRight = Math.max(-1, Math.min(1, (d ? 1 : 0) - (a ? 1 : 0) + this.touch.moveRight - this.touch.steer));
    inp.throttle = Math.max(w ? 1 : 0, this.touch.throttle);
    inp.brake = Math.max(s ? 1 : 0, this.touch.brake);
    inp.handbrake = Math.max(space ? 1 : 0, this.touch.handbrake);
    inp.steer = Math.max(-1, Math.min(1, (a ? 1 : 0) - (d ? 1 : 0) + this.touch.steer));
    inp.jog = shift || this.touch.jog;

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
