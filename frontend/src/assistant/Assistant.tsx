import { useNavigationType } from "react-router";
import { isFileUIPart } from "ai";
import { messageText, useConversationChat } from "./conversations";
import { scoreImageTypes, useScoreImages } from "./scoreImage";
import ScoreThumbnail from "./ScoreThumbnail";
import { ArrowDown, ArrowUp, ImagePlus, RefreshCw, Square, X } from "lucide-react";
import { Fragment, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { conversationPath, VisitsContext } from "../navigation/usePageNavigation";
import { preloadable } from "../navigation/preloadable";
import ConversationSidebar from "./ConversationSidebar";
import { LoadingPlaceholder } from "../ui/LoadingPlaceholder";
import BrandMark from "../brand/BrandMark";
import "./Assistant.css";

const messageModule = preloadable(() => import("./MessageParts"));
const MessageParts = messageModule.Component;

interface AssistantProps {
  active: boolean;
  conversationId?: string;
  onCreated: (id: string) => void;
}

export default function Assistant({ active, conversationId, onCreated }: AssistantProps) {
  const visits = useContext(VisitsContext);
  const { chat, history, sendQuestion, regenerateReply, turnSaved } = useConversationChat(active, conversationId, onCreated);
  const { messages, status, stop } = chat;
  const lastQuestion = messages.findLast(message => message.role === "user");
  const savedIds = useMemo(() => new Set(history.data?.messages.map(message => message.id)), [history.data]);
  const [draft, setDraft] = useState("");
  const scores = useScoreImages();
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const turns = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;
  const navigation = useNavigationType();
  const [draftId, setDraftId] = useState(conversationId);
  if (draftId !== conversationId) {
    // 首轮保存只补上地址，保留生成期间输入的下一句（包括正在其他栏目时）。
    if (draftId || (active && navigation !== "REPLACE")) {
      setDraft("");
      scores.clear();
      setFollowing(true);
    }
    setDraftId(conversationId);
  }

  useEffect(() => {
    if (active && conversationId) void messageModule.preload();
  }, [active, conversationId]);

  useLayoutEffect(() => {
    if (busy) return visits?.protectConversation(conversationPath(conversationId));
  }, [busy, visits, conversationId]);

  useLayoutEffect(() => {
    const viewport = log.current;
    if (!viewport || !turns.current || !following) return;
    // 工具卡片和谱面按需加载，消息流结束后内容还可能变高。
    const observer = new ResizeObserver(() => {
      viewport.scrollTop = viewport.scrollHeight;
    });
    observer.observe(turns.current);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [active, conversationId, empty, following]);

  if (!active) return null;

  const canSend = scores.attachments.length === scores.files.length && (scores.files.length > 0 || !!draft.trim());
  function send() {
    if (!canSend || busy) return;
    setFollowing(true);
    void sendQuestion(draft.trim(), scores.files);
    setDraft("");
    scores.clear();
    input.current?.focus();
  }

  function retryLastQuestion() {
    // 失败的轮次不在服务端历史中，不能用 regenerate。
    if (!lastQuestion || busy) return;
    setFollowing(true);
    void sendQuestion(messageText(lastQuestion), lastQuestion.parts.filter(isFileUIPart), lastQuestion.id);
    input.current?.focus();
  }

  function regenerateLastReply() {
    if (!lastQuestion) return;
    setFollowing(true);
    void regenerateReply(lastQuestion.id);
  }

  function resetNewChat() {
    chat.setMessages([]);
    chat.clearError();
    setDraft("");
    scores.clear();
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
          <div className="welcome-beats"><BrandMark /></div>
          <h1>今天想练什么节奏？</h1>
        </header> : (
          <div className="assistant-log" role="log" aria-label="对话" ref={log}
            onScroll={({ currentTarget: el }) => {
              setFollowing(el.scrollHeight - el.clientHeight - el.scrollTop < 48);
            }}>
            <div ref={turns}>
              <Suspense fallback={<LoadingPlaceholder label="正在加载消息…" />}>
                {messages.map(message => {
                  const latest = message === messages.at(-1);
                  const notice = message.notice;
                  const saved = savedIds.has(message.id);
                  const canRegenerate = latest && !busy && saved && message.role === "assistant" && notice?.kind !== "unconfirmed";
                  return <Fragment key={message.id}>
                    <MessageParts message={message} streaming={latest && busy}
                      saved={saved || (latest && turnSaved)}>
                      {canRegenerate && <button type="button" onClick={regenerateLastReply} title="重新生成" aria-label="重新生成">
                        <RefreshCw size={16} />
                      </button>}
                    </MessageParts>
                    {notice && <div className="turn-notice">
                      <span role={!latest || notice.kind === "stopped" ? "status" : "alert"}>{notice.text}</span>
                      {latest && !busy && !saved && notice.kind === "retry" &&
                        <button type="button" onClick={retryLastQuestion}>重试</button>}
                    </div>}
                  </Fragment>;
                })}
              </Suspense>
              {status === "submitted" && <p role="status">正在回复…</p>}
            </div>
          </div>
        )}
        <form className="assistant-composer" onSubmit={event => { event.preventDefault(); send(); }}>
          {scores.attachments.length > 0 && <div className="score-attachments">
            {scores.attachments.map((item, index) => <div className="score-attachment" key={index}>
              {item.type === "ready" ? <ScoreThumbnail file={item.file} images={scores.files} alt={`待发送的谱图 ${index + 1}`} /> :
                item.type === "loading" ? <span role="status">正在读取谱图…</span> :
                  <span role="alert">{item.message}</span>}
              <button type="button" aria-label={`移除谱图 ${index + 1}`} title="移除谱图" onClick={() => {
                scores.remove(item);
                input.current?.focus();
              }}><X size={16} /></button>
            </div>)}
          </div>}
          <input hidden multiple ref={fileInput} type="file" accept={scoreImageTypes.join(",")} onChange={event => {
            const files = event.currentTarget.files;
            if (files?.length) void scores.add(files);
            event.currentTarget.value = "";
            input.current?.focus();
          }} />
          <button type="button" className="attach-score" aria-label="上传谱图" title="可多选或粘贴谱图，按顺序生成击拍练习"
            onClick={() => fileInput.current?.click()}><ImagePlus size={21} /></button>
          <textarea ref={input} aria-label="消息" rows={1}
            placeholder={scores.files.length ? "直接发送生成击拍练习…" : empty ? "问个节奏问题，或让我出一道练习题…" : "继续提问…"}
            onPaste={event => {
              if (!event.clipboardData.files.length) return;
              event.preventDefault();
              void scores.add(event.clipboardData.files);
            }}
            onFocus={() => { void messageModule.preload(); }}
            value={draft} onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                send();
              }
            }} />
          {!empty && !following && <button type="button" className="jump-latest" aria-label="回到最新消息"
            title="回到最新消息" onClick={() => setFollowing(true)}><ArrowDown size={19} /></button>}
          {busy
            ? <button type="button" aria-label="停止生成" title="停止生成" onClick={event => {
              // 停止后 React 会在本次点击结束前将同一按钮切回 submit，避免误发下一句。
              event.preventDefault();
              void stop();
            }}><Square size={16} fill="currentColor" /></button>
            : <button type="submit" aria-label="发送" title="发送 (Enter)" disabled={!canSend}><ArrowUp size={22} /></button>}
        </form>
      </>}
    </section>
  </div>;
}
