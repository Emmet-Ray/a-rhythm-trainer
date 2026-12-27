import { useNavigationType } from "react-router";
import { messageText, useConversationChat } from "./conversations";
import { ArrowUp, Ear, Hand, Music2, Square } from "lucide-react";
import { Fragment, useContext, useLayoutEffect, useRef, useState } from "react";
import { conversationPath, VisitsContext } from "../navigation/usePageNavigation";
import ConversationSidebar from "./ConversationSidebar";
import { LoadingPlaceholder } from "../ui/LoadingPlaceholder";
import BrandMark from "../brand/BrandMark";
import "./Assistant.css";

const prompts = [
  { icon: Hand, text: "拍手总是抢拍怎么办？" },
  { icon: Music2, text: "切分音怎么数？" },
  { icon: Ear, text: "怎么练节奏听写？" },
];

interface AssistantProps {
  active: boolean;
  conversationId?: string;
  onCreated: (id: string) => void;
}

export default function Assistant({ active, conversationId, onCreated }: AssistantProps) {
  const visits = useContext(VisitsContext);
  const { chat, history } = useConversationChat(active, conversationId, onCreated);
  const { messages, sendMessage, status, stop } = chat;
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;
  const navigation = useNavigationType();
  const [draftId, setDraftId] = useState(conversationId);
  if (draftId !== conversationId) {
    // 首轮保存只补上地址，保留生成期间输入的下一句（包括正在其他栏目时）。
    if (draftId || (active && navigation !== "REPLACE")) setDraft("");
    setDraftId(conversationId);
  }

  useLayoutEffect(() => {
    if (busy) return visits?.protectConversation(conversationPath(conversationId));
  }, [busy, visits, conversationId]);

  useLayoutEffect(() => { follow.current = true; }, [conversationId]);
  useLayoutEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [active, messages, status]);

  if (!active) return null;

  function send(text = draft.trim(), messageId?: string) {
    if (!text || busy) return;
    follow.current = true;
    void sendMessage({ text, messageId }, { body: { pydanticAiEntryId: history.data?.headId } });
    if (!messageId) setDraft("");
    input.current?.focus();
  }

  function retryLastQuestion() {
    // 失败的轮次不在服务端历史中，不能用 regenerate。
    const question = messages.findLast(message => message.role === "user");
    if (question) send(messageText(question), question.id);
  }

  function resetNewChat() {
    chat.setMessages([]);
    chat.clearError();
    setDraft("");
    input.current?.focus();
  }

  const waitingForHistory = conversationId && !history.data;
  return <div className="assistant-workspace">
    <ConversationSidebar conversationId={conversationId} busy={busy} onReset={resetNewChat} />
    <section className="design-system assistant" aria-label="节奏助手">
      <title>节奏助手 · 节奏训练</title>
      {waitingForHistory && (history.isPending ? <LoadingPlaceholder label="正在恢复对话…" /> :
        <div className="conversation-error">
          <p role="alert">{history.isError ? "无法读取对话，请检查后端连接。" : "对话不存在。"}</p>
          {history.isError && <button type="button" onClick={() => void history.refetch()}>重新加载</button>}
        </div>)}
      {!waitingForHistory && <>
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
              const text = messageText(message);
              const latest = message === messages.at(-1);
              const notice = message.notice;
              return <Fragment key={message.id}>
                {text && <p data-role={message.role} aria-label={message.role === "user" ? "你" : "节奏助手"}>{text}</p>}
                {notice && <div className="turn-notice">
                  <span role={!latest || notice.kind === "stopped" ? "status" : "alert"}>{notice.text}</span>
                  {latest && !busy && notice.kind === "retry" &&
                    <button type="button" onClick={retryLastQuestion}>重试</button>}
                </div>}
              </Fragment>;
            })}
            {status === "submitted" && <p role="status">正在回复…</p>}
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
            <span>回复完成后自动保存</span>
            {busy
              ? <button type="button" aria-label="停止生成" onClick={event => {
                // 停止后 React 会在本次点击结束前将同一按钮切回 submit，避免误发下一句。
                event.preventDefault();
                void stop();
              }}><Square size={16} fill="currentColor" /></button>
              : <button type="submit" aria-label="发送" disabled={!draft.trim()}><ArrowUp size={22} /></button>}
          </div>
        </form>
        {empty && <div className="assistant-prompts">
          {prompts.map(({ icon: Icon, text }) =>
            <button key={text} type="button" onClick={() => { setDraft(text); input.current?.focus(); }}>
              <Icon size={17} aria-hidden="true" />{text}
            </button>)}
        </div>}
      </>}
    </section>
  </div>;
}
