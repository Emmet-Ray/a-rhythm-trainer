import { useNavigationType } from "react-router";
import { messageText, useConversationChat } from "./conversations";
import { ArrowUp, Check, CircleAlert, Ear, Hand, LoaderCircle, Music2, Square } from "lucide-react";
import { Fragment, lazy, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { conversationPath, VisitsContext } from "../navigation/usePageNavigation";
import ConversationSidebar from "./ConversationSidebar";
import { LoadingPlaceholder } from "../ui/LoadingPlaceholder";
import BrandMark from "../brand/BrandMark";
import "./Assistant.css";

const AssistantExerciseCard = lazy(() => import("./AssistantExerciseCard"));

function ToolStatus({ state, children }: { state: "pending" | "done" | "failed"; children: string }) {
  const Icon = state === "pending" ? LoaderCircle : state === "done" ? Check : CircleAlert;
  return <div className="assistant-tool-status" role="status" data-state={state}>
    <Icon size={16} aria-hidden="true" />{children}
  </div>;
}

const prompts = [
  { icon: Hand, text: "出一道击拍题" },
  { icon: Music2, text: "切分音怎么数？" },
  { icon: Ear, text: "出一道听写题" },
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
  // 以已保存的消息为准，避免在流中途失败后留下无法恢复的练习入口。
  const savedIds = useMemo(() => new Set(history.data?.messages.map(message => message.id)), [history.data]);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const turns = useRef<HTMLDivElement>(null);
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

  useLayoutEffect(() => {
    const viewport = log.current;
    if (!viewport || !turns.current) return;
    follow.current = true;
    // 工具卡片和谱面按需加载，消息流结束后内容还可能变高。
    const observer = new ResizeObserver(() => {
      if (follow.current) viewport.scrollTop = viewport.scrollHeight;
    });
    observer.observe(turns.current);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [active, conversationId, empty]);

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
            <div ref={turns}>
              {messages.map(message => {
                const latest = message === messages.at(-1);
                const notice = message.notice;
                return <Fragment key={message.id}>
                  {message.parts.map((part, index) => {
                    if (part.type === "text" && part.text) {
                      return <p key={index} data-role={message.role} aria-label={message.role === "user" ? "你" : "节奏助手"}>{part.text}</p>;
                    }
                    if (part.type === "tool-get_practice_history") {
                      if (part.state === "output-available") {
                        return <ToolStatus key={part.toolCallId} state="done">已查询练习记录</ToolStatus>;
                      }
                      if (part.state === "output-error") {
                        return <ToolStatus key={part.toolCallId} state="failed">练习记录查询失败</ToolStatus>;
                      }
                      return latest && busy && <ToolStatus key={part.toolCallId} state="pending">正在查询练习记录…</ToolStatus>;
                    }
                    // 出题参数校验失败时，模型可以修正重试，跳过未生成卡片的调用。
                    if (part.type !== "tool-create_rhythm_exercise" || part.state === "output-error") return null;
                    if (part.state === "output-available" && savedIds.has(message.id)) {
                      return <Suspense key={part.toolCallId} fallback={<p role="status">正在加载练习…</p>}>
                        <AssistantExerciseCard item={part.output} />
                      </Suspense>;
                    }
                    return latest && busy && <ToolStatus key={part.toolCallId} state="pending">正在生成练习…</ToolStatus>;
                  })}
                  {notice && <div className="turn-notice">
                    <span role={!latest || notice.kind === "stopped" ? "status" : "alert"}>{notice.text}</span>
                    {latest && !busy && notice.kind === "retry" &&
                      <button type="button" onClick={retryLastQuestion}>重试</button>}
                  </div>}
                </Fragment>;
              })}
              {status === "submitted" && <p role="status">正在回复…</p>}
            </div>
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
