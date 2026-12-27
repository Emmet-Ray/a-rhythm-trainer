import { useQuery } from "@tanstack/react-query";
import { History, PanelLeftClose, PanelLeftOpen, SquarePen, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { conversationPath } from "../navigation/usePageNavigation";
import { conversationList } from "./conversations";
import { lockModalScroll } from "../ui/modalScroll";

export default function ConversationSidebar({ conversationId, busy, onReset }: { conversationId?: string; busy: boolean; onReset: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const list = useQuery(conversationList);

  useEffect(() => {
    if (!open) return;
    const dialog = drawer.current!;
    const desktop = window.matchMedia("(min-width: 1001px)");
    const close = () => dialog.close();
    desktop.addEventListener("change", close);
    const unlock = lockModalScroll();
    dialog.showModal();
    return () => {
      desktop.removeEventListener("change", close);
      unlock();
      dialog.close();
    };
  }, [open]);

  const newChat = busy
    ? <button className="new-chat" disabled><SquarePen size={18} />新对话</button>
    : <Link className="new-chat" to="/" title="新对话" onClick={event => {
        if (conversationId || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onReset();
      }}><SquarePen size={18} />新对话</Link>;
  const history = <nav aria-label="历史对话" className="conversation-list">
    {list.isPending && <p role="status">正在读取对话…</p>}
    {list.isError && <button onClick={() => void list.refetch()}>读取失败，点击重试</button>}
    {list.data?.length === 0 && <p>还没有保存的对话</p>}
    {list.data?.map(({ id, title }) =>
      <Link key={id} to={conversationPath(id)} title={title} aria-current={id === conversationId ? "page" : undefined}
        aria-disabled={busy || undefined} onClick={event => {
          if (busy || id === conversationId) event.preventDefault();
          setOpen(false);
        }}>{title}</Link>)}
  </nav>;

  return <>
    <aside className="conversation-sidebar" data-collapsed={collapsed}>
      <div>
        {!collapsed && <h2>历史对话</h2>}
        <button aria-label={collapsed ? "展开历史对话" : "收起历史对话"} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
      </div>
      {newChat}
      {!collapsed && history}
    </aside>
    <div className="conversation-toolbar">
      <button onClick={() => setOpen(true)} aria-expanded={open}><History size={18} />历史对话</button>
      {newChat}
    </div>
    <dialog className="site-menu-drawer design-system" ref={drawer} aria-label="历史对话"
      onClose={() => setOpen(false)} onClick={event => {
        if (event.target === event.currentTarget && event.clientX > event.currentTarget.getBoundingClientRect().right) setOpen(false);
      }}>
      <div className="site-menu-heading">历史对话
        <button className="site-menu-button" aria-label="关闭历史对话" onClick={() => setOpen(false)}><X size={20} /></button>
      </div>
      {open && history}
    </dialog>
  </>;
}
