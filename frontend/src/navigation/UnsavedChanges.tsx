import { Modal } from "../ui/Modal";
import { useContext, useEffect } from "react";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";

export function UnsavedChanges({ dirty }: { dirty: boolean }) {
  const router = useContext(UNSAFE_DataRouterContext);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  return router ? <NavigationGuard dirty={dirty} /> : null;
}

function NavigationGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker(dirty);
  if (blocker.state !== "blocked") return null;
  return <Modal title="离开编辑页" description="未保存的修改将丢失。" onClose={() => blocker.reset()}>
    {close => <div className="app-dialog-footer">
      <button type="button" data-dialog-autofocus onClick={close}>取消</button>
      <button type="button" className="app-dialog-danger" onClick={() => blocker.proceed()}>离开</button>
    </div>}
  </Modal>;
}
