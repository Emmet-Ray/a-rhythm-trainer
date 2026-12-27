import { Modal } from "../ui/Modal";
import { useContext, useEffect, useLayoutEffect } from "react";
import { matchPath, useBlocker } from "react-router";
import { conversationRoute, VisitsContext } from "./usePageNavigation";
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

// React Router 只支持一个 blocker，编辑保护与会话切换共用此入口。
export function NavigationGuard({ visits }: { visits: PageVisits }) {
  function changesConversation(pathname: string) {
    return visits.generatingConversationPath && pathname !== visits.generatingConversationPath
      && (pathname === "/" || !!matchPath(conversationRoute, pathname));
  }
  const blocker = useBlocker(({ nextLocation, historyAction }) =>
    visits.editorDirty || (historyAction !== "REPLACE" && !!changesConversation(nextLocation.pathname)));

  if (blocker.state !== "blocked") return null;
  if (changesConversation(blocker.location.pathname) || !visits.editorDirty) {
    return <Modal title="正在生成回复" description="请等待回复完成或停止生成后再切换对话。" onClose={blocker.reset}>
      {close => <div className="app-dialog-footer">
        <button type="button" data-dialog-autofocus onClick={close}>知道了</button>
      </div>}
    </Modal>;
  }
  return <Modal title="离开编辑页" description="未保存的修改将丢失。" onClose={() => blocker.reset()}>
    {close => <div className="app-dialog-footer">
      <button type="button" data-dialog-autofocus onClick={close}>取消</button>
      <button type="button" className="app-dialog-danger" onClick={() => blocker.proceed()}>离开</button>
    </div>}
  </Modal>;
}
