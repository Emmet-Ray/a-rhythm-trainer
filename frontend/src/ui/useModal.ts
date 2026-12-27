import { useLayoutEffect, useRef } from "react";
import { useAnimatedDismiss } from "./useAnimatedDismiss";
import { lockModalScroll } from "./modalScroll";

export function useModal(onClose: () => void) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useAnimatedDismiss(dialog, onClose);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    const unlock = lockModalScroll();
    element.showModal();
    const focus = element.querySelector<HTMLElement>("[data-dialog-autofocus]");
    focus?.focus({ preventScroll: true });
    if (focus instanceof HTMLInputElement) focus.select();
    return () => {
      element.close(); unlock();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return { dialog, dismiss };
}
