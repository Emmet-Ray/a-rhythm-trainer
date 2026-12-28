import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { Ellipsis, History, PanelLeftClose, PanelLeftOpen, Pencil, SquarePen, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { conversationPath } from "../navigation/usePageNavigation";
import { conversationList, type ConversationSummary } from "./conversations";
import { ConversationDialog } from "./ConversationDialog";
import { lockModalScroll } from "../ui/modalScroll";

export default function ConversationSidebar({ conversationId, busy, onReset }: { conversationId?: string; busy: boolean; onReset: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<{ action: "rename" | "delete"; conversation: ConversationSummary }>();
  const navigate = useNavigate();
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
  const history = <nav aria-label="历史会话" className="conversation-list">
    {list.isPending && <p role="status">正在读取对话…</p>}
    {list.isError && <button onClick={() => void list.refetch()}>读取失败，点击重试</button>}
    {list.data?.length === 0 && <p>还没有保存的对话</p>}
    {list.data?.map(conversation => {
      const { id, title } = conversation;
      return <div className="conversation-row" key={id}>
        <Link to={conversationPath(id)} title={title} aria-current={id === conversationId ? "page" : undefined}
          aria-disabled={busy || undefined} onClick={event => {
            if (busy || id === conversationId) event.preventDefault();
            setOpen(false);
          }}>{title}</Link>
        <Popover.Root>
          <Popover.Trigger className="conversation-options" aria-label={`管理对话「${title}」`} disabled={busy}>
            <Ellipsis size={18} />
          </Popover.Trigger>
          <Popover.Content className="conversation-actions" aria-label="对话操作" align="end" sideOffset={4} collisionPadding={8}>
            <Popover.Close onClick={() => setEditing({ action: "rename", conversation })}>
              <Pencil size={16} />重命名
            </Popover.Close>
            <Popover.Close className="delete-conversation" onClick={() => setEditing({ action: "delete", conversation })}>
              <Trash2 size={16} />删除
            </Popover.Close>
          </Popover.Content>
        </Popover.Root>
      </div>;
    })}
  </nav>;

  return <>
    <aside className="conversation-sidebar" data-collapsed={collapsed}>
      <div>
        {!collapsed && <h2>节奏助手</h2>}
        <button aria-label={collapsed ? "展开历史会话" : "收起历史会话"} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
      </div>
      {newChat}
      {!collapsed && <>
        <h3>历史会话</h3>
        {history}
      </>}
    </aside>
    <div className="conversation-toolbar">
      <button onClick={() => setOpen(true)} aria-expanded={open}><History size={18} />历史会话</button>
      {newChat}
    </div>
    <dialog className="site-menu-drawer design-system" ref={drawer} aria-label="历史会话"
      onClose={() => setOpen(false)} onClick={event => {
        if (event.target === event.currentTarget && event.clientX > event.currentTarget.getBoundingClientRect().right) setOpen(false);
      }}>
      <div className="site-menu-heading">历史会话
        <button className="site-menu-button" aria-label="关闭历史会话" onClick={() => setOpen(false)}><X size={20} /></button>
      </div>
      {open && history}
    </dialog>
    {editing && <ConversationDialog {...editing} onClose={() => setEditing(undefined)} onDeleted={() => {
      if (editing.conversation.id === conversationId) {
        setOpen(false);
        void navigate("/", { replace: true });
      }
    }} />}
  </>;
}
