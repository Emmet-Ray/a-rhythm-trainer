import { useInfiniteQuery } from "@tanstack/react-query";
import { historyKey } from "./conversation";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type RefObject } from "react";
import { X, Plus, PanelLeftClose } from "lucide-react";
import { deleteSession, listSessions, type SessionName, type SessionSummary } from "../api/assistant";
import { ConversationActions } from "./ConversationActions";
import { AsyncStatus } from "../ui/AsyncStatus";

/** 按需读取历史摘要；打开和删除都由后端检查归属。 */
export function ConversationHistory({ panelRef, anchor, currentId, onOpen, onDeleted, onRename, onClose, placement = "popover", onNew }: {
  onRename: (id: string, title: string, signal: AbortSignal) => Promise<SessionName>;
  panelRef?: Ref<HTMLElement>; anchor?: RefObject<HTMLButtonElement | null>; placement?: "popover" | "sidebar"; onNew?: () => void; currentId?: string; onOpen: (id: string) => Promise<boolean>; onDeleted: (id: string) => void; onClose: () => void;
}) {
  const history = useInfiniteQuery({
    queryKey: historyKey, initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => listSessions(signal, pageParam),
    getNextPageParam: (page, _, offset) => {
      const next = offset + page.sessions.length;
      return page.sessions.length && next < page.total ? next : undefined;
    },
  });
  const items = history.data?.pages.flatMap(page => page.sessions) ?? [];
  const [working, setWorking] = useState(false);
  const [openError, setError] = useState("");
  const error = openError || history.error?.message;
  const busy = working || history.isPending || history.isFetchingNextPage;
  const lifetime = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  useImperativeHandle(panelRef, () => panel.current!);
  useLayoutEffect(() => {
    if (placement === "sidebar" || !anchor) return;
    const place = () => {
      const trigger = anchor.current, element = panel.current;
      if (!trigger || !element) return;
      const button = trigger.getBoundingClientRect();
      const container = trigger.closest(".assistant-panel")!.getBoundingClientRect();
      const left = Math.max(16, container.left + 16);
      const right = Math.min(window.innerWidth - 16, container.right - 16);
      const width = Math.min(340, right - left);
      element.style.width = `${width}px`;
      element.style.left = `${Math.max(left, Math.min(button.right - width, right - width))}px`;
      element.style.top = `${button.bottom + 8}px`;
      element.style.maxHeight = `${Math.max(80, Math.min(460, window.innerHeight - button.bottom - 24))}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    if (anchor.current) observer.observe(anchor.current);
    window.addEventListener("resize", place);
    return () => { observer.disconnect(); window.removeEventListener("resize", place); };
  }, [anchor, placement]);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    if (placement === "popover") heading.current?.focus();
    return () => controller.abort();
  }, [placement]);
  async function remove(item: SessionSummary) {
    setWorking(true);
    try {
      await deleteSession(item.id, lifetime.current!.signal);
      onDeleted(item.id);
      await history.refetch();
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    } finally { setWorking(false); }
  }
  return <section ref={panel} id="assistant-history" className={`assistant-history assistant-history--${placement}`} role={placement === "popover" ? "dialog" : "region"} aria-label="历史对话">
    <div className="assistant-history-heading">
      <h3 ref={heading} tabIndex={-1}>{placement === "sidebar" ? "节奏助手" : "历史对话"}</h3>
      <button type="button" onClick={onClose} aria-label={placement === "sidebar" ? "收起会话列表" : "关闭历史对话"}>{placement === "sidebar" ? <PanelLeftClose size={20} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}</button>
    </div>
    {placement === "sidebar" && <><button type="button" className="assistant-sidebar-new" onClick={onNew}><Plus size={18} aria-hidden="true" />新对话</button><p className="assistant-history-caption">最近对话</p></>}
    {error && <p className="assistant-error" role="alert">{error} <button type="button" disabled={busy} onClick={() => { setError(""); void history.refetch(); }}>重试</button></p>}
    {!busy && !error && !items.length && <p className="assistant-history-empty">暂无对话</p>}
    <ul>{items.map(item => <li key={item.id} data-current={item.id === currentId}>
      <button type="button" className="assistant-history-open" title={`${item.title}${item.updated_at ? ` · ${new Date(item.updated_at).toLocaleString()}` : ""}`} disabled={item.unreadable} aria-disabled={busy || item.unreadable} aria-current={item.id === currentId ? "true" : undefined}
        onClick={async () => { if (busy) return; setWorking(true); setError(""); if (!await onOpen(item.id)) setError("无法打开对话，请重试。"); setWorking(false); }}>
        <span className="assistant-history-title">{item.title}</span>
        {item.unreadable && <small>无法读取</small>}
      </button>
      <ConversationActions item={item} busy={busy} onDelete={() => remove(item)}
        onRename={async title => {
          const saved = await onRename(item.id, title, lifetime.current!.signal);
          await history.refetch();
          return saved;
        }} />
    </li>)}</ul>
    <AsyncStatus pending={busy} label="正在读取…" />
    {history.hasNextPage && <button type="button" disabled={busy} onClick={() => void history.fetchNextPage()}>加载更多</button>}
  </section>;
}
