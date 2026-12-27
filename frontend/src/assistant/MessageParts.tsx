import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import { lazy, Suspense } from "react";
import { workspaceModule } from "../exercise-workspace/workspaceModules";
import type { Message } from "./conversations";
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

export function MessageParts({ message, streaming, saved }: {
  message: Message;
  streaming: boolean;
  saved: boolean;
}) {
  // step-start 是模型请求的边界，同一轮工具纠错时保留原来的占位。
  const parts = message.parts.filter(part => part.type !== "step-start");
  let adjusting = false;
  return parts.map((part, index) => {
    if (part.type === "text" && part.text) {
      return <p key={index} data-role={message.role} aria-label={message.role === "user" ? "你" : "节奏助手"}>{part.text}</p>;
    }
    if (part.type === "tool-get_practice_history") {
      if (part.state === "output-available") return <HistoryStatus key={part.toolCallId} state="done" />;
      if (part.state === "output-error") return <HistoryStatus key={part.toolCallId} state="failed" />;
      return streaming && <HistoryStatus key={part.toolCallId} state="pending" />;
    }
    if (part.type !== "tool-create_rhythm_exercise" || message.notice) return null;
    if (part.state === "output-available") {
      adjusting = false;
      return <Suspense key={part.toolCallId} fallback={
        <ExercisePlaceholder compact={part.output?.mode === "dictation"} label="正在加载练习…" />
      }>
        <AssistantExerciseCard item={part.output} saved={saved} />
      </Suspense>;
    }
    if (!streaming) return null;
    if (part.state === "output-error") {
      adjusting = true;
      if (index !== parts.length - 1) return null;
    }
    // 参数仅用于估计卡片高度，题名和谱面必须来自校验后的工具结果。
    return <ExercisePlaceholder key={index === parts.length - 1 ? "pending" : part.toolCallId}
      compact={part.input?.mode === "dictation"} label={adjusting ? "正在调整练习…" : "正在编写练习…"} />;
  });
}
