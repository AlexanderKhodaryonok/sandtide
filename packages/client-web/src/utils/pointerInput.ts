/** Shared pointer/keyboard input rules for the renderer and camera controls. */
export const POINTER_CLICK_SLOP_PX = 4;

/** PC mouse input only: synthetic replays and touch pointers never drive game actions. */
export function isTrustedMousePointer(e: PointerEvent): boolean {
  return e.isTrusted && e.pointerType !== "touch";
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}
