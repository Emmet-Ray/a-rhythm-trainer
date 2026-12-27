import { useChat } from "@ai-sdk/react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { DefaultChatTransport, validateUIMessages, type UIMessage } from "ai";
import { ArrowUp, Ear, Hand, Music2, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LoadingPlaceholder } from "../ui/LoadingPlaceholder";
import BrandMark from "../brand/BrandMark";
import "./Assistant.css";

const prompts = [
  { icon: Hand, text: "拍手总是抢拍怎么办？" },
  { icon: Music2, text: "切分音怎么数？" },
  { icon: Ear, text: "怎么练节奏听写？" },
];

const storageKey = "rhythm-trainer.conversation";
type Message = UIMessage<unknown, {
  "conversation-saved": { conversation_id: string; entry_ids: string[] };
}>;
type Conversation = { id: string; headId: string; messages: Message[] };

// 服务端拥有历史。只发送本次提问，避免把停止或失败的轮次带入下一次请求。
const transport = new DefaultChatTransport<Message>({
  prepareSendMessagesRequest: ({ id, trigger, messages, body }) => ({
    body: { ...body, id, trigger, messages: messages.slice(-1) },
  }),
});

function lastConversationId() {
  try { return localStorage.getItem(storageKey); }
  catch { return null; }
}

async function loadConversation(id: string, signal: AbortSignal): Promise<Conversation | null> {
  const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("无法读取对话");
  const { headId, messages } = await response.json();
  if (typeof headId !== "string" || !headId) throw new Error("会话版本缺失");
  return { id, headId, messages: await validateUIMessages<Message>({ messages }) };
}

export default function Assistant({ active }: { active: boolean }) {
  const [id] = useState(lastConversationId);
  // 历史只用于初始化。切换页面或窗口重新获得焦点时，保留 useChat 中的实时状态。
  const history = useQuery({
    queryKey: ["conversation", id],
    queryFn: id ? ({ signal }) => loadConversation(id, signal) : skipToken,
    enabled: active && !!id,
    staleTime: Infinity,
  });
  if (id && history.isPending) return active ? <LoadingPlaceholder label="正在恢复对话…" /> : null;
  if (history.isError) return active ? <div className="design-system">
    <p role="alert">无法读取上次对话，请检查后端连接。</p>
    <button type="button" onClick={() => void history.refetch()}>重新加载</button>
  </div> : null;
  return <Chat active={active} initial={history.data} />;
}

function Chat({ active, initial }: { active: boolean; initial?: Conversation | null }) {
  const head = useRef(initial?.headId);
  const [remembered, setRemembered] = useState(true);
  const { messages, sendMessage, status, stop, error } = useChat<Message>({
    id: initial?.id,
    messages: initial?.messages,
    transport,
    onData(part) {
      if (part.type !== "data-conversation-saved") return;
      head.current = part.data.entry_ids.at(-1);
      try {
        localStorage.setItem(storageKey, part.data.conversation_id);
        setRemembered(true);
      } catch { setRemembered(false); }
    },
  });
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;

  useEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [active, messages, status]);

  if (!active) return null;

  function send() {
    const text = draft.trim();
    if (!text || busy) return;
    follow.current = true;
    void sendMessage({ text }, { body: { pydanticAiEntryId: head.current } });
    setDraft("");
    input.current?.focus();
  }

  return <section className="design-system assistant" aria-label="节奏助手">
    <title>节奏助手 · 节奏训练</title>
    {empty ? <header className="assistant-welcome">
      <BrandMark />
      <h1>今天想练什么节奏？</h1>
    </header> : <>
      <h1>节奏助手</h1>
      <div className="assistant-log" role="log" aria-label="对话" ref={log}
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}>
        {messages.map(message => {
          const text = message.parts.map(part => part.type === "text" ? part.text : "").join("");
          return text && <p key={message.id} data-role={message.role} aria-label={message.role === "user" ? "你" : "节奏助手"}>{text}</p>;
        })}
        {status === "submitted" && <p role="status">正在回复…</p>}
        {error && <p role="alert">{error.message.includes("DEEPSEEK_API_KEY")
          ? "请在后端配置 DEEPSEEK_API_KEY 后重启服务。"
          : "助手暂时无法回复，请刷新页面后重试。"}</p>}
      </div>
    </>}
    <form className="assistant-composer" onSubmit={event => { event.preventDefault(); send(); }}>
      <textarea ref={input} aria-label="消息" rows={2} placeholder="问一个节奏问题…"
        value={draft} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            send();
          }
        }} />
      <div>
        <span>{remembered ? "回复完成后自动保存" : "浏览器无法记住会话，刷新后无法自动恢复"}</span>
        {busy
          ? <button type="button" aria-label="停止生成" onClick={() => void stop()}><Square size={16} fill="currentColor" /></button>
          : <button type="submit" aria-label="发送" disabled={!draft.trim()}><ArrowUp size={22} /></button>}
      </div>
    </form>
    {empty && <div className="assistant-prompts">
      {prompts.map(({ icon: Icon, text }) =>
        <button key={text} type="button" onClick={() => { setDraft(text); input.current?.focus(); }}>
          <Icon size={17} aria-hidden="true" />{text}
        </button>)}
    </div>}
  </section>;
}
