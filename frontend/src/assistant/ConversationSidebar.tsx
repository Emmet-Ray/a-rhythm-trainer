import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleStop, Ellipsis, History, LoaderCircle, PanelLeftClose, PanelLeftOpen, Pencil, SquarePen, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { conversationPath } from "../navigation/usePageNavigation";
import { conversationList, type ConversationSummary, type LiveConversations, type TurnStatus } from "./conversations";
import { pendingPath, type ConversationRoute } from "./useConversationRoute";
import { ConversationDialog } from "./ConversationDialog";
import { lockModalScroll } from "../ui/modalScroll";

type Props = {
  route: ConversationRoute;
  live: LiveConversations;
  onDiscard: (key: string) => void;
};

export default function ConversationSidebar({ route, live, onDiscard }: Props) {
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

  function remove(key: string) {
    onDiscard(key);
    if (key === route.key) {
      setOpen(false);
      void navigate("/", { replace: true });
    }
  }
  const newChat = <Link className="new-chat" to="/" title="新对话" onClick={() => setOpen(false)}>
    <SquarePen size={18} />新对话
  </Link>;
  const pending = Array.from(live).filter(([, item]) => !item.session.history).reverse();
  const history = <nav aria-label="历史会话" className="conversation-list">
    {list.isPending && <p role="status">正在读取对话…</p>}
    {list.isError && <button onClick={() => void list.refetch()}>读取失败，点击重试</button>}
    {!pending.length && list.data?.length === 0 && <p>还没有保存的对话</p>}
    {pending.map(([key, { title, status }]) => <div className="conversation-row" key={key}>
      <Link to={pendingPath(key)} title={title} aria-current={key === route.key ? "page" : undefined}
        onClick={() => setOpen(false)}>{title}</Link>
      <TurnIndicator status={status} />
      {status !== "generating" && <button className="conversation-options" aria-label={`移除未保存的对话「${title}」`}
        onClick={() => remove(key)}><X size={16} /></button>}
    </div>)}
    {list.data?.map(conversation => {
      const { id, title } = conversation;
      if (pending.some(([, item]) => item.savedId === id)) return null;
      const status = live.get(route.keyFor(id))?.status;
      return <div className="conversation-row" key={id}>
        <Link to={conversationPath(id)} title={title} aria-current={id === route.conversationId ? "page" : undefined}
          onClick={event => {
            if (id === route.conversationId) event.preventDefault();
            setOpen(false);
          }}>{title}</Link>
        {status && <TurnIndicator status={status} />}
        <Popover.Root>
          <Popover.Trigger className="conversation-options" aria-label={`管理对话「${title}」`} disabled={status === "generating"}>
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
    {editing && <ConversationDialog {...editing} onClose={() => setEditing(undefined)}
      onDeleted={() => remove(route.keyFor(editing.conversation.id))} />}
  </>;
}

function TurnIndicator({ status }: { status: TurnStatus }) {
  if (status === "generating") return <LoaderCircle className="conversation-generating" size={16} aria-label="生成中" />;
  if (status === "stopped") return <CircleStop size={16} aria-label="已停止" />;
  return <CircleAlert size={16} aria-label="回复失败" />;
}
