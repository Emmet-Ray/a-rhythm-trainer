import * as Popover from "@radix-ui/react-popover";
import { isFileUIPart } from "ai";
import { Check, ChevronDown, CircleAlert, Copy, LoaderCircle } from "lucide-react";
import { lazy, memo, type ReactNode, Suspense, useEffect, useState } from "react";
import type { AssistantModel } from "../api/assistantModels";
import { workspaceModule } from "../exercise-workspace/workspaceModules";
import AssistantMarkdown from "./AssistantMarkdown";
import ScoreThumbnail from "./ScoreThumbnail";
import { messageText, type Message, type TokenUsage } from "./conversations";
import "../exercises/ExerciseCard.css";

const AssistantExerciseCard = lazy(() => {
  // 首张卡片和练习工作区并行加载，点击时只需挂载浮层。
  void workspaceModule.preload();
  return import("./AssistantExerciseCard");
});

function HistoryStatus({ state }: { state: "pending" | "done" | "failed" }) {
  const Icon = state === "pending" ? LoaderCircle : state === "done" ? Check : CircleAlert;
  return <div className="assistant-tool-status" role="status" data-state={state}>
    <Icon size={16} aria-hidden="true" />
    {state === "pending" ? "正在查询练习记录…" : state === "done" ? "已查询练习记录" : "练习记录查询失败"}
  </div>;
}

function ExercisePlaceholder({ label, compact }: { label: string; compact: boolean }) {
  return <div className="exercise-card exercise-placeholder" role="status">
    <div className="assistant-tool-status" data-state="pending">
      <LoaderCircle size={16} aria-hidden="true" />{label}
    </div>
    {!compact && <div className="exercise-placeholder-score" aria-hidden="true" />}
    <footer aria-hidden="true"><span /><span /></footer>
  </div>;
}

const formatTokens = new Intl.NumberFormat("zh-CN").format;
const formatHitRate = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 }).format;

function TokenUsagePopover({ modelName, usage }: { modelName?: string; usage: TokenUsage }) {
  const { inputTokens, outputTokens, cachedInputTokens, reasoningTokens } = usage;
  const total = formatTokens(inputTokens + outputTokens);
  const input = formatTokens(inputTokens);
  const output = formatTokens(outputTokens);
  return <Popover.Root>
    <Popover.Trigger className="usage-trigger" title={`本轮用量 · ${total} tokens`}
      aria-label={`${modelName ?? "本轮"}，${total} tokens，查看用量明细`}>
      {modelName ? <span className="reply-model">{modelName}</span> : `${total} tokens`}
      <ChevronDown size={13} aria-hidden="true" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="design-system token-details" aria-label="本轮 Token 用量"
        side="top" align="start" sideOffset={6} collisionPadding={12} hideWhenDetached>
        {modelName && <strong>{modelName}</strong>}
        <dl>
          <div><dt>输入</dt><dd>{input}</dd></div>
          {cachedInputTokens === undefined
            ? <div className="token-subtotal"><dt>缓存明细</dt><dd>未提供</dd></div>
            : <>
              <div className="token-subtotal">
                <dt>缓存命中{inputTokens > 0 && ` (${formatHitRate(cachedInputTokens / inputTokens)})`}</dt>
                <dd>{formatTokens(cachedInputTokens)}</dd>
              </div>
              <div className="token-subtotal"><dt>缓存未命中</dt><dd>{formatTokens(inputTokens - cachedInputTokens)}</dd></div>
            </>}
          <div><dt>输出</dt><dd>{output}</dd></div>
          {reasoningTokens != null && <div className="token-subtotal"><dt>其中推理</dt><dd>{formatTokens(reasoningTokens)}</dd></div>}
          <div><dt>本轮合计</dt><dd>{total} tokens</dd></div>
        </dl>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

const messageTime = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });

function MessageActions({ text, usage, modelName, timestamp, children }: {
  text: string;
  usage?: TokenUsage;
  modelName?: string;
  timestamp?: string;
  children: ReactNode;
}) {
  const date = timestamp ? new Date(timestamp) : null;
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 2000);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("已复制");
    } catch {
      setFeedback("复制失败，请手动复制");
    }
  }
  return <div className="message-actions" data-visible={!!children || !!usage || !!modelName || !!feedback}>
    {text.trim() && <button type="button" onClick={copy} title="复制消息" aria-label="复制消息">
      {feedback === "已复制" ? <Check size={16} /> : <Copy size={16} />}
    </button>}
    {children}
    {usage ? <TokenUsagePopover modelName={modelName} usage={usage} />
      : modelName && <span className="reply-model" title={modelName}>{modelName}</span>}
    {date && Number.isFinite(date.getTime()) &&
      <time dateTime={timestamp} title={date.toLocaleString("zh-CN")}>{messageTime.format(date)}</time>}
    <span role="status">{feedback}</span>
  </div>;
}

export default memo(function MessageParts({ message, models, streaming, saved, children }: {
  message: Message;
  models: AssistantModel[];
  streaming: boolean;
  saved: boolean;
  children: ReactNode;
}) {
  // step-start 是模型请求的边界，同一轮工具纠错时保留原来的占位。
  const parts = message.parts.filter(part => part.type !== "step-start");
  const images = message.role === "user" ? parts.filter(isFileUIPart).filter(file => file.url.startsWith("data:image/")) : [];
  const content = parts.map((part, index) => {
    if (isFileUIPart(part) && images.includes(part)) {
      return <ScoreThumbnail key={index} file={part} images={images} alt={`上传的谱图 ${images.indexOf(part) + 1}`} />;
    }
    if (part.type === "text" && part.text) {
      return message.role === "assistant"
        ? <AssistantMarkdown key={index} text={part.text} streaming={streaming && part.state !== "done"} />
        : <p key={index}>{part.text}</p>;
    }
    if (part.type === "tool-get_practice_history") {
      if (part.state === "output-available") return <HistoryStatus key={part.toolCallId} state="done" />;
      if (part.state === "output-error") return <HistoryStatus key={part.toolCallId} state="failed" />;
      return streaming && <HistoryStatus key={part.toolCallId} state="pending" />;
    }
    if (part.type !== "tool-create_rhythm_exercise" || (message.notice && !saved)) return null;
    if (part.state === "output-available") {
      return <Suspense key={part.toolCallId} fallback={
        <ExercisePlaceholder compact={part.output?.mode === "dictation"} label="正在加载练习…" />
      }>
        <AssistantExerciseCard item={part.output} saved={saved} />
      </Suspense>;
    }
    if (!streaming) return null;
    if (part.state === "output-error" && index !== parts.length - 1) return null;
    const previous = parts.slice(0, index).findLast(p => p.type === "tool-create_rhythm_exercise");
    const adjusting = part.state === "output-error" || previous?.state === "output-error";
    // 参数仅用于估计卡片高度，题名和谱面必须来自校验后的工具结果。
    return <ExercisePlaceholder key={index === parts.length - 1 ? "pending" : part.toolCallId}
      compact={part.input?.mode === "dictation"} label={adjusting ? "正在调整练习…" : "正在编写练习…"} />;
  });
  const text = streaming && message.role === "assistant" ? "" : messageText(message);
  const { usage, model } = message.role === "assistant" && !streaming ? message.metadata ?? {} : {};
  const modelName = model && (models.find(item => item.id === model)?.name ?? model);
  const timestamp = message.metadata?.sentAt ?? message.metadata?.pydantic_ai?.timestamp;
  return <div className="assistant-message" data-role={message.role} role="group"
    aria-label={message.role === "user" ? "你" : "节奏助手"}>
    {content}
    {(text.trim() || children || usage || modelName || (images.length > 0 && timestamp)) &&
      <MessageActions text={text} usage={usage} modelName={modelName} timestamp={timestamp}>{children}</MessageActions>}
  </div>;
});
