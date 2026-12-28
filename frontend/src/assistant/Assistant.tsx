import { useQuery } from "@tanstack/react-query";
import { assistantModels } from "../api/assistantModels";
import { Link } from "react-router";
import { isFileUIPart } from "ai";
import { messageText, useConversationChat } from "./conversations";
import { scoreImageTypes, scoreImages, type ScoreAttachment } from "./scoreImage";
import ScoreThumbnail from "./ScoreThumbnail";
import { ArrowDown, ArrowUp, ImagePlus, RefreshCw, Square, X } from "lucide-react";
import { Fragment, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ConversationRoute } from "./useConversationRoute";
import { preloadable } from "../navigation/preloadable";
import ConversationSidebar from "./ConversationSidebar";
import ModelSelector from "./ModelSelector";
import { LoadingPlaceholder } from "../ui/LoadingPlaceholder";
import BrandMark from "../brand/BrandMark";
import "./Assistant.css";

const preferenceKey = "rhythm-trainer.assistant-model";

function preferredModel() {
  try { return localStorage.getItem(preferenceKey); }
  catch { return null; }
}

const messageModule = preloadable(() => import("./MessageParts"));
const MessageParts = messageModule.Component;

type Draft = { text: string; attachments: ScoreAttachment[]; model?: string };
const emptyDraft: Draft = { text: "", attachments: [] };

export default function Assistant({ route }: { route: ConversationRoute }) {
  const { active, conversationId } = route;
  const { sessionKey, chat, history, sendQuestion, regenerateReply, turnSaved, live, discard } = useConversationChat(route);
  const { messages, status, stop } = chat;
  const lastQuestion = messages.findLast(message => message.role === "user");
  const savedIds = useMemo(() => new Set(history.data?.messages.map(message => message.id)), [history.data]);
  const hasSavedImages = useMemo(() => history.data?.messages.some(
    message => message.role === "user" && message.parts.some(isFileUIPart),
  ) ?? false, [history.data]);
  const available = useQuery({ ...assistantModels, enabled: active });
  const [preference, setPreference] = useState(preferredModel);
  const [drafts, setDrafts] = useState(() => new Map<string, Draft>());
  // 首次提交后路由可能还在过渡，此时输入的下一句已经属于发起请求的 Chat。
  const draftKey = route.key ?? (live.has(sessionKey) ? sessionKey : "new");
  const { text: draft, attachments, model: selection } = drafts.get(draftKey) ?? emptyDraft;
  const models = available.data?.models ?? [];
  // 仅新对话可默认使用首个模型，历史消息不能在未选择时发给其他服务商。
  const defaultModelId = conversationId ? history.data?.messages.at(-1)?.metadata?.model : preference ?? models[0]?.id;
  const modelId = selection ?? defaultModelId;
  const model = models.find(item => item.id === modelId);
  function updateDraft(change: (draft: Draft) => Draft) {
    setDrafts(previous => {
      const draft = previous.get(draftKey) ?? { ...emptyDraft, model: modelId };
      return new Map(previous).set(draftKey, change(draft));
    });
  }
  const scores = scoreImages(attachments, update => updateDraft(current => ({
    ...current, attachments: update(current.attachments),
  })));
  function forget(key: string) {
    route.forget(key);
    discard(key);
    setDrafts(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  }
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const turns = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  const [readingKey, setReadingKey] = useState(draftKey);
  if (readingKey !== draftKey) {
    setReadingKey(draftKey);
    setFollowing(true);
  }
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;

  useEffect(() => {
    if (active && conversationId) void messageModule.preload();
  }, [active, conversationId]);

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
  }, [active, draftKey, empty, following]);

  if (!active) return null;

  const catalogError = available.data && Object.values(available.data.providers).some(status => status !== "ready");
  const canReply = !!model && (model.supportsImages || !hasSavedImages);
  const canRetry = canReply && (model.supportsImages || !lastQuestion?.parts.some(isFileUIPart));
  const incompatible = model && !model.supportsImages && (hasSavedImages || scores.files.length > 0);
  const canSend = !!model && !incompatible && scores.attachments.length === scores.files.length
    && (scores.files.length > 0 || !!draft.trim());
  function send() {
    if (!model || !canSend || busy) return;
    setFollowing(true);
    if (!sendQuestion(model.id, draft.trim(), scores.files)) return;
    setDrafts(previous => {
      const next = new Map(previous);
      next.delete(draftKey);
      return next.set(sessionKey, { ...emptyDraft, model: model.id });
    });
    input.current?.focus();
  }

  function retryLastQuestion() {
    // 失败的轮次不在服务端历史中，不能用 regenerate。
    if (!model || !lastQuestion || busy) return;
    setFollowing(true);
    void sendQuestion(model.id, messageText(lastQuestion), lastQuestion.parts.filter(isFileUIPart), lastQuestion.id);
    input.current?.focus();
  }

  function regenerateLastReply() {
    if (!model || !lastQuestion) return;
    setFollowing(true);
    void regenerateReply(model.id, lastQuestion.id);
  }

  const waitingForHistory = conversationId && !history.data;
  return <div className="assistant-workspace">
    <ConversationSidebar route={route} live={live} onDiscard={forget} />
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
                  const canRegenerate = canReply && latest && !busy && saved && message.role === "assistant" && notice?.kind !== "unconfirmed";
                  return <Fragment key={message.id}>
                    <MessageParts message={message} models={models} streaming={latest && busy}
                      saved={saved || (latest && turnSaved)}>
                      {canRegenerate && <button type="button" onClick={regenerateLastReply} title="重新生成" aria-label="重新生成">
                        <RefreshCw size={16} />
                      </button>}
                    </MessageParts>
                    {notice && <div className="turn-notice">
                      <span role={!latest || notice.kind === "stopped" ? "status" : "alert"}>{notice.text}</span>
                      {latest && !busy && !saved && notice.kind === "retry" &&
                        <button type="button" disabled={!canRetry} onClick={retryLastQuestion}>重试</button>}
                    </div>}
                  </Fragment>;
                })}
              </Suspense>
              {status === "submitted" && <p role="status">正在思考…</p>}
            </div>
          </div>
        )}
        <form className="assistant-composer" onSubmit={event => { event.preventDefault(); send(); }}>
          {available.isPending ? <div className="model-note" role="status">正在读取模型列表…</div>
            : available.isError || (catalogError && !model) ? <div className="model-note" role="alert">无法更新模型列表，<Link to="/settings?category=assistant">前往设置刷新</Link></div>
            : available.data && !model ? <div className="model-note" role="status">
              {models.length ? "上次使用的模型不可用，请重新选择。" : "还没有可用模型。"} <Link to="/settings?category=assistant">前往设置</Link>
            </div> : incompatible && <div className="model-note" role="status">此对话包含谱图，请切换到支持图片的模型。</div>}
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
          <button type="button" disabled={!model?.supportsImages} className="attach-score" aria-label="上传谱图" title="可多选或粘贴谱图，按顺序生成击拍练习"
            onClick={() => fileInput.current?.click()}><ImagePlus size={21} /></button>
          <textarea ref={input} aria-label="消息" rows={1}
            placeholder={scores.files.length ? "直接发送生成击拍练习…" : empty ? "问个节奏问题，或让我出一道练习题…" : "继续提问…"}
            onPaste={event => {
              if (!event.clipboardData.files.length) return;
              event.preventDefault();
              void scores.add(event.clipboardData.files);
            }}
            onFocus={() => { void messageModule.preload(); }}
            value={draft} onChange={event => {
              const text = event.target.value;
              updateDraft(current => ({ ...current, text }));
            }}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                send();
              }
            }} />
          {models.length > 0 && <ModelSelector models={models} selected={model}
            requiresImages={hasSavedImages || (busy && !!lastQuestion?.parts.some(isFileUIPart))} onSelect={id => {
              updateDraft(current => ({ ...current, model: id }));
              setPreference(id);
              try { localStorage.setItem(preferenceKey, id); } catch { /* 仅在当前页面记住选择。 */ }
            }} />}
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
