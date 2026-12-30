import { useEffect, useRef } from "react";
import { usePracticeKey } from "./usePracticeShortcuts";

export const durationKeys = { whole: "Q", half: "W", quarter: "D", eighth: "F", sixteenth: "G" } as const;
export const dictationKeys = { triplet: "T", dot: ".", remove: "Backspace", clear: "Shift+Backspace" } as const;

export function measureForShortcut(code: string, selected: number, count: number) {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  const index = digit ? Number(digit[1]) - 1
    : code === "ArrowLeft" ? selected - 1
    : code === "ArrowRight" ? selected + 1
    : -1;
  return index >= 0 && index < count ? index : undefined;
}

export function useDictationInputShortcuts(enabled: boolean) {
  const controls = useRef<HTMLFieldSetElement>(null);
  usePracticeKey(event => {
    const fieldset = controls.current;
    if (!enabled || !fieldset || fieldset.disabled) return;
    if (event.key === "Shift") {
      fieldset.dataset.shift = "";
      return;
    }

    // 按键和鼠标共用按钮的禁用条件、输入校验和作答记录。
    const key = /^Key[A-Z]$/.test(event.code) ? event.code.slice(3)
      : event.code === "Period" ? "." : event.code === "Backspace" ? "Backspace" : undefined;
    if (!key) return;
    const shortcut = event.shiftKey ? `Shift+${key}` : key;
    const button = fieldset.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="${shortcut}"]:enabled`);
    if (!button) return;
    return () => {
      button.animate([{ backgroundColor: "var(--ds-tint)", borderColor: "var(--ds-primary)" }, {}], 200);
      button.click();
    };
  }, true);

  useEffect(() => {
    const fieldset = controls.current;
    if (!enabled || !fieldset) return;
    const reset = () => { delete fieldset.dataset.shift; };
    const keyUp = (event: KeyboardEvent) => { if (!event.shiftKey) reset(); };
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", reset);
    return () => {
      reset();
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", reset);
    };
  }, [enabled]);
  return controls;
}
