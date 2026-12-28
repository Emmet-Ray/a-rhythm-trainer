import { Modal } from "../ui/Modal";
import { useContext, useEffect, useLayoutEffect } from "react";
import { useBlocker } from "react-router";
import { VisitsContext } from "./usePageNavigation";
import type { PageVisits } from "./PageVisits";

export function UnsavedChanges({ dirty }: { dirty: boolean }) {
  const visits = useContext(VisitsContext);
  useLayoutEffect(() => {
    if (dirty) return visits?.protectEditor();
  }, [visits, dirty]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  return null;
}

export function NavigationGuard({ visits }: { visits: PageVisits }) {
  const blocker = useBlocker(() => visits.editorDirty);
  if (blocker.state !== "blocked") return null;
  return <Modal title="离开编辑页" description="未保存的修改将丢失。" onClose={() => blocker.reset()}>
    {close => <div className="app-dialog-footer">
      <button type="button" data-dialog-autofocus onClick={close}>取消</button>
      <button type="button" className="app-dialog-danger" onClick={() => blocker.proceed()}>离开</button>
    </div>}
  </Modal>;
}
