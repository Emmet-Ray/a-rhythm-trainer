import { useEffect, useEffectEvent } from "react";

export function canReceivePracticeKey(): boolean {
  return !document.querySelector("dialog:modal, .practice-shortcuts-panel:popover-open");
}

/** 字母快捷键允许从普通按钮触发，但不截获输入、选择控件的字母搜索或其他弹层交互。 */
export function canUsePracticeShortcut(event: KeyboardEvent): boolean {
  return !event.defaultPrevented && !event.repeat && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
    && canReceivePracticeKey()
    && !(event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input, textarea, select, [role='textbox'], [role='combobox'], [role='listbox'], [role='menu'], [role='tree'], [role='grid'], [role='slider'], [role='spinbutton']")));
}

/** Event handling, button hints and help all use this definition. */
export const practiceShortcuts = {
  practice: { key: "H", label: "击拍练习" },
  listen: { key: "L", label: "试听" },
  answer: { key: "A", label: "播放我的答案" },
  verify: { key: "V", label: "验证当前小节" },
  reference: { key: "R", label: "查看答案／返回作答" },
  stop: { key: "S", label: "停止" },
  previous: { key: "P", label: "上一题" },
  next: { key: "N", label: "下一题" },
} as const;
export function practiceShortcutAction(code: string) {
  return (Object.keys(practiceShortcuts) as (keyof typeof practiceShortcuts)[]).find(action => `Key${practiceShortcuts[action].key}` === code);
}
export function usePracticeShortcuts(actions: Partial<Record<keyof typeof practiceShortcuts, () => void>>) {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
      if (!canUsePracticeShortcut(event)) return;
      const name = practiceShortcutAction(event.code);
      const action = name ? actions[name] : undefined;
      if (!action) return;
      event.preventDefault();
      // 快捷键已接管操作，释放旧按钮焦点，避免后续空格仍激活旧按钮。
      // 只在实际执行快捷键时处理；Tab、Enter、空格及未绑定按键不受影响。
      if (event.target instanceof HTMLElement) {
        const control = event.target.closest<HTMLElement>("button, a");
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
