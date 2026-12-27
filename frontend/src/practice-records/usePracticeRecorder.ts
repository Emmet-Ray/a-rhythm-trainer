import { useEffectEvent, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useVisitState } from "../navigation/usePageNavigation";
import type { RhythmExercise } from "../rhythm/RhythmModel";
import type { TappingAttemptRecorder, DictationEvent } from "../practice/PracticeEvents";
import { recordDictationEvent, recordTappingAttempt } from "./practiceRecords";
import type { ExerciseContext } from "./PracticeRecord";
import { createPracticeRecordWriter } from "./practiceRecordStorage";

/** 访问快照持有写入器，离页后继续保存，返回时恢复本次作答和失败状态。 */
export function usePracticeRecorder({ mode, context, exercise, scope, answerExposed = false }: {
  mode: "tapping" | "dictation";
  context?: ExerciseContext;
  exercise: RhythmExercise | null;
  scope: string;
  answerExposed?: boolean;
}) {
  const [writer] = useVisitState(`record-pending:${scope}`, createPracticeRecordWriter);
  const error = useSyncExternalStore(writer.subscribe, writer.getError, writer.getError);
  const active = useRef(true);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const startAttempt: TappingAttemptRecorder = (conditions) => {
    if (mode !== "tapping" || !context || !exercise || !active.current) return;
    // 局部练习只显示本轮反馈，不累计历史；旧调用省略范围即整首。
    if (conditions.range && (conditions.range.startMeasure !== 0 || (conditions.range.startEventIndex ?? 0) !== 0 || conditions.range.endMeasure !== exercise.measures.length)) return;
    const id = crypto.randomUUID();
    const timingWindows = { ...conditions.timingWindows };
    let completedAt: string | undefined;
    return (result) => {
      if (!active.current) return;
      completedAt ??= new Date().toISOString();
      const attempt = { ...result, id, completedAt, bpm: conditions.bpm, ...(conditions.metronomeEnabled !== undefined ? { metronomeEnabled: conditions.metronomeEnabled } : {}), timingWindows };
      const current = writer.current;
      void writer.save(recordTappingAttempt(current?.mode === "tapping" ? current : null, context, exercise, attempt));
    };
  };

  function dictation(event: DictationEvent) {
    if (mode !== "dictation" || !context || !exercise || !active.current) return;
    const current = writer.current;
    let session = current?.mode === "dictation" ? current : null;
    if (!session && event.type === "edit") return;
    const id = session?.attempts[0].id ?? crypto.randomUUID();
    const at = new Date().toISOString();
    if (answerExposed) session = recordDictationEvent(session, context, exercise, id, { type: "view-answer" }, at);
    const next = recordDictationEvent(session, context, exercise, id, event, at);
    if (next && next !== current) void writer.save(next);
  }

  // 编辑题目后回到听写，也要立即更新已存在的尝试；仅打开页面不创建记录。
  const exposeExistingAttempt = useEffectEvent(() => {
    if (writer.current?.mode === "dictation") dictation({ type: "view-answer" });
  });
  useLayoutEffect(() => { if (answerExposed) exposeExistingAttempt(); }, [answerExposed]);

  return { startAttempt, dictation, retry: writer.retry, error };
}
