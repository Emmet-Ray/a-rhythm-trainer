import { createContext, useContext, useEffect, useEffectEvent, type RefObject } from "react";

export const PracticeKeyboardScope = createContext<RefObject<HTMLDialogElement | null> | null>(null);

export function canReceivePracticeKey(scope?: HTMLDialogElement | null): boolean {
  if (document.querySelector(".practice-shortcuts-panel:popover-open")) return false;
  const dialogs = document.querySelectorAll("dialog:modal");
  // 练习弹窗里的快捷键仍然生效，叠加历史或确认对话框后暂停。
  return scope ? dialogs.length === 1 && dialogs[0] === scope : dialogs.length === 0;
}

/** 播放范围复选框可显式允许练习快捷键，空格仍按原生行为切换。 */
export function canUsePracticeShortcut(event: KeyboardEvent, scope?: HTMLDialogElement | null, allowShift = false): boolean {
  if (event.repeat) return false;
  return !event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && (allowShift || !event.shiftKey) && !event.altKey
    && canReceivePracticeKey(scope)
    && !(event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input:not([type='checkbox'][data-practice-shortcuts]), textarea, select, [role='textbox'], [role='combobox'], [role='listbox'], [role='menu'], [role='tree'], [role='grid'], [role='slider'], [role='spinbutton']")));
}

/** Event handling, button hints and help all use this definition. */
export const practiceShortcuts = {
  practice: { key: "H", label: "击拍练习" },
  listen: { key: "L", label: "试听" },
  answer: { key: "A", label: "播放我的答案" },
  verify: { key: "V", label: "验证当前小节" },
  reference: { key: "R", label: "查看答案／返回作答" },
  scope: { key: "B", label: "仅播放当前小节" },
  stop: { key: "S", label: "停止" },
  previous: { key: "P", label: "上一题" },
  next: { key: "N", label: "下一题" },
} as const;
export function practiceShortcutAction(code: string) {
  return (Object.keys(practiceShortcuts) as (keyof typeof practiceShortcuts)[]).find(action => `Key${practiceShortcuts[action].key}` === code);
}
export function usePracticeShortcuts(actions: Partial<Record<keyof typeof practiceShortcuts, () => void>>) {
  usePracticeKey(event => {
    const name = practiceShortcutAction(event.code);
    return name ? actions[name] : undefined;
  });
}

/** 仅匹配到可执行操作时接管按键。Shift 组合由显式启用的调用方匹配。 */
export function usePracticeKey(resolve: (event: KeyboardEvent) => (() => void) | undefined, allowShift = false) {
  const scope = useContext(PracticeKeyboardScope);
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (!canUsePracticeShortcut(event, scope?.current, allowShift)) return;
    const action = resolve(event);
    if (!action) return;
    event.preventDefault();
    // 释放旧按钮焦点，避免后续空格仍激活旧按钮。
    if (event.target instanceof HTMLElement) {
      const control = event.target.closest<HTMLElement>("button, a, input[data-practice-shortcuts]");
      if (control === document.activeElement) control?.blur();
    }
    action();
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
