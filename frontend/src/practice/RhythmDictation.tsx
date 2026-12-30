import { Check, Eye, EyeOff } from "lucide-react";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import { createDictationState, type DictationState } from "./DictationState";
import {
  RhythmEditor,
  canEditRhythmElements,
  type RhythmEditorHandle,
} from "./RhythmEditor";
import { RhythmDraftScore } from "../rhythm/notation/RhythmDraftScore";

import type { RhythmElement, RhythmExercise } from "../rhythm/RhythmModel";
import RhythmPlayback from "./RhythmPlayback";
import PracticeFrame from "./PracticeFrame";
import PracticeCue from "./PracticeCue";
import PracticeResult from "./PracticeResult";
import { measureForShortcut } from "./useDictationShortcuts";
import { practiceShortcuts, usePracticeKey, usePracticeShortcuts } from "./usePracticeShortcuts";
import type { DictationEvent } from "./PracticeEvents";

{
  /*
    # 交互过程：
    # 初始乐谱空白
    # 1. 用户点击播放按钮，播放音频（可能重复多次）
    # 2. 用户听出来了一些节奏，开始填写
    # 3. 用户点击验证答案（最少听出来一小节可以验证答案）
    # 4. 反馈：正确/有错误
    # 重复1-4，直到所有小节的节奏都被回答正确

    # 核心内容是乐谱交互（写、删、验证），我想的最理想的状态是用户直接在乐谱上写/删
    */
}
/**
 * 判断小节的记谱是否一致，不修改输入；三连音保留组边界并比较组内音符。
 * 空白答案不通过；其余按数量、顺序、kind、noteValue 和 dots 比较。
 * dots 省略等同于 0，不接受仅总时值相同的不同写法。
 * expected 应为已校验的标准小节；本函数不负责拍数校验或三连音组展开。
 */
// eslint-disable-next-line react-refresh/only-export-components -- 与听写组件同文件维护，导出纯函数供测试；修改此导出时可能触发完整刷新。
export function isMeasureAnswerCorrect(
  answer: readonly RhythmElement[],
  expected: readonly RhythmElement[],
): boolean {
  if (answer.length === 0 || answer.length !== expected.length) return false;

  return answer.every((event, index) => {
    const target = expected[index];
    if (event.kind === "triplet" || target.kind === "triplet") {
      return (
        event.kind === "triplet" &&
        target.kind === "triplet" &&
        event.notes.length === 3 &&
        target.notes.length === 3 &&
        isMeasureAnswerCorrect(event.notes, target.notes)
      );
    }
    return (
      event.kind === target.kind &&
      event.noteValue === target.noteValue &&
      event.tieFromPrevious === target.tieFromPrevious &&
      (event.dots ?? 0) === (target.dots ?? 0)
    );
  });
}

type RhythmDictationProps = {
  exercise: RhythmExercise | null;
  bpm: number;
  metronomeEnabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  settingsPanel?: ReactNode;
  onRecord?: (event: DictationEvent) => void;
  /** 可选受控作答；工作区负责历史恢复，听写组件不依赖路由或存储。 */
  session?: {
    state: DictationState;
    onChange: Dispatch<SetStateAction<DictationState>>;
  };
};

// 核心的节奏听写组件
// 一次挂载对应一道题；调用方换题时通过 key 重建，清空答案和交互状态。
export function RhythmDictation({
  exercise,
  bpm,
  metronomeEnabled = true,
  onBusyChange,
  settingsPanel,
  session,
  onRecord,
}: RhythmDictationProps) {
  const [localState, setLocalState] = useState(() =>
    createDictationState(exercise),
  );
  const {
    selectedMeasureIndex,
    playbackScope,
    answerMeasures,
    measureVerdicts,
  } = session?.state ?? localState;
  const updateState = session?.onChange ?? setLocalState;
  const [countdown, setCountdown] = useState<number | null>(null);
  const [resultVisible, setResultVisible] = useState(false);
  const editorRef = useRef<RhythmEditorHandle>(null);
  const [isReferenceAnswerVisible, setIsReferenceAnswerVisible] =
    useState(false);
  // 首次查看从正在作答的小节开始，此后两张谱面独立记住位置。
  const [referenceMeasureIndex, setReferenceMeasureIndex] = useState<number>();
  const visibleMeasureIndex = isReferenceAnswerVisible ? referenceMeasureIndex ?? selectedMeasureIndex : selectedMeasureIndex;
  const playScope = playbackScope === "all" ? "all" : visibleMeasureIndex;
  const referenceAnswerId = useId();
  const referenceMeasures = useMemo(
    () => exercise?.measures.map(({ elements }) => elements) ?? [],
    [exercise],
  );
  const hasSelectedMeasure = answerMeasures[selectedMeasureIndex] !== undefined;
  // 不把编辑器尚不能作答的题判成用户错误。
  const expectedMeasures = useMemo(
    () =>
      exercise?.measures.map(({ elements }) => {
        if (canEditRhythmElements(elements)) return elements;
        return null;
      }) ?? [],
    [exercise],
  );
  const expectedMeasure = expectedMeasures[selectedMeasureIndex];
  const isComplete =
    measureVerdicts.length > 0 &&
    measureVerdicts.every((verdict) => verdict === "correct");

  function verifySelectedMeasure() {
    if (isReferenceAnswerVisible || !hasSelectedMeasure || !expectedMeasure || isComplete || measureVerdicts[selectedMeasureIndex] !== "unchecked") return;
    editorRef.current?.clearMessage();
    const correct = isMeasureAnswerCorrect(
      answerMeasures[selectedMeasureIndex],
      expectedMeasure,
    );
    const nextVerdicts = measureVerdicts.map(
      (verdict, index): DictationState["measureVerdicts"][number] =>
        index === selectedMeasureIndex
          ? correct
            ? "correct"
            : "incorrect"
          : verdict,
    );
    onRecord?.({ type: "verify", measureIndex: selectedMeasureIndex, correct, answerMeasures });
    updateState((previous) => ({ ...previous, measureVerdicts: nextVerdicts }));
    if (nextVerdicts.every((verdict) => verdict === "correct"))
      setResultVisible(true);
  }

  function toggleReferenceAnswer() {
    if (!exercise) return;
    if (!isReferenceAnswerVisible) {
      setReferenceMeasureIndex(index => index ?? selectedMeasureIndex);
      if (!isComplete) onRecord?.({ type: "view-answer" });
    }
    setResultVisible(false);
    setIsReferenceAnswerVisible((previous) => !previous);
  }

  function selectAnswerMeasure(index: number) {
    updateState(previous => ({ ...previous, selectedMeasureIndex: index }));
  }

  function togglePlaybackScope() {
    updateState(previous => ({
      ...previous,
      playbackScope: previous.playbackScope === "all" ? "measure" : "all",
    }));
  }

  usePracticeKey(event => {
    const index = measureForShortcut(event.code, visibleMeasureIndex, referenceMeasures.length);
    // 首尾小节继续占用左右键，避免焦点框跳到弹窗或上一个按钮。
    if (index === undefined && event.code !== "ArrowLeft" && event.code !== "ArrowRight") return;
    return () => {
      if (index === undefined) return;
      if (isReferenceAnswerVisible) return setReferenceMeasureIndex(index);
      editorRef.current?.clearMessage();
      selectAnswerMeasure(index);
    };
  });
  usePracticeShortcuts({
    verify: isReferenceAnswerVisible || isComplete ? undefined : verifySelectedMeasure,
    reference: toggleReferenceAnswer,
    scope: exercise ? togglePlaybackScope : undefined,
  });

  function measuresForPlayback(measures: RhythmElement[][]) {
    return playScope === "all" ? measures : measures.slice(playScope, playScope + 1);
  }

  return (
    <div className="rhythm-dictation design-system">
      <PracticeFrame
        settingsPanel={settingsPanel}
        scopeControls={
                <div
                  className="dictation-scope"
                  role="group"
                  aria-label="播放范围"
                >
                  <label className="practice-scope-toggle" title={`${practiceShortcuts.scope.label}（${practiceShortcuts.scope.key}）`}>
                    <input
                      type="checkbox"
                      data-practice-shortcuts=""
                      aria-keyshortcuts={practiceShortcuts.scope.key}
                      checked={playbackScope === "measure"}
                      disabled={!exercise}
                      onChange={togglePlaybackScope}
                    />
                    <span>{practiceShortcuts.scope.label}</span>
                    <kbd aria-hidden="true">{practiceShortcuts.scope.key}</kbd>
                  </label>
                </div>
        }
        toolbar={
          <>
          <div className="dictation-playbar">
            {/* 调速或切换播放范围时取消排程。切换可见小节只影响下一次播放。 */}
            <RhythmPlayback
              key={`${bpm}-${playbackScope}`}
              bpm={bpm}
              metronomeEnabled={metronomeEnabled}
              onCountInChange={setCountdown}
              onStart={() => setResultVisible(false)}
              onPlaybackStarted={source => {
                if (source === "question" && !isComplete) onRecord?.({ type: "play", scope: playScope, bpm, metronomeEnabled });
              }}
              onBusyChange={onBusyChange}
              timeSignature={exercise?.timeSignature ?? null}
              options={[
                {
                  id: "question",
                  shortcut: "listen",
                  label: "播放题目",
                  stopLabel: "停止",
                  measures: exercise ? measuresForPlayback(referenceMeasures) : null,
                },
                {
                  id: "answer",
                  shortcut: "answer",
                  label: "播放我的答案",
                  stopLabel: "停止",
                  measures: measuresForPlayback(answerMeasures),
                },
              ]}

            />
          </div>
          <PracticeResult passed={isComplete && resultVisible ? true : null} complete />
          </>
        }
      >
        <RhythmEditor
          dictationShortcuts
          readOnly={isComplete}
          preview={
            isReferenceAnswerVisible && exercise ? (
              <section
                id={referenceAnswerId}
                className="dictation-reference"
                aria-label="参考答案"
              >
                <RhythmDraftScore
                  navigationLabel="小节"
                  measures={referenceMeasures}
                  selectedMeasureIndex={visibleMeasureIndex}
                  onSelectMeasure={setReferenceMeasureIndex}
                  timeSignature={exercise.timeSignature}
                  overlay={
                    countdown !== null ? (
                      <PracticeCue countdown={countdown} />
                    ) : null
                  }
                />
              </section>
            ) : null
          }
          scoreOverlay={
            countdown !== null ? (
              <PracticeCue countdown={countdown} />
            ) : null
          }
          measureFeedback={measureVerdicts}
          ref={editorRef}
          emptyContent={
            <div className="empty-practice-score" role="status">
              请先生成题目
            </div>
          }
          measures={answerMeasures}
          timeSignature={exercise?.timeSignature ?? { beats: 4, beatType: 4 }}
          selectedMeasureIndex={selectedMeasureIndex}
          onSelectMeasure={selectAnswerMeasure}
          onChange={(measureIndex, elements) => {
            if (isComplete || JSON.stringify(answerMeasures[measureIndex]) === JSON.stringify(elements)) return;
            onRecord?.({ type: "edit", measureIndex, answerMeasures: answerMeasures.map((measure, index) => index === measureIndex ? elements : measure) });
            setResultVisible(false);
            updateState((previous) => ({
              ...previous,
              answerMeasures: previous.answerMeasures.map((measure, index) =>
                index === measureIndex ? elements : measure,
              ),
              measureVerdicts: previous.measureVerdicts.map((verdict, index) =>
                index === measureIndex ? "unchecked" : verdict,
              ),
            }));
          }}
        />
        <div className="dictation-verification">
          <div
            className="dictation-verification-result"
            inert={isReferenceAnswerVisible}
            style={
              isReferenceAnswerVisible ? { visibility: "hidden" } : undefined
            }
          >
            <button
              className="dictation-verify"
              title={`${practiceShortcuts.verify.label}（${practiceShortcuts.verify.key}）`}
              aria-keyshortcuts={practiceShortcuts.verify.key}
              type="button"
              disabled={!hasSelectedMeasure || !expectedMeasure || isComplete}
              onClick={verifySelectedMeasure}
            >
              <Check className="ui-icon ui-icon--action" aria-hidden="true" focusable="false" />验证当前小节
              <kbd aria-hidden="true">{practiceShortcuts.verify.key}</kbd>
            </button>
          </div>
          <button
            type="button"
            aria-pressed={isReferenceAnswerVisible}
            disabled={!exercise}
            aria-controls={referenceAnswerId}
            title={`${isReferenceAnswerVisible ? "返回作答" : "查看答案"}（${practiceShortcuts.reference.key}）`}
            aria-keyshortcuts={practiceShortcuts.reference.key}
            onClick={toggleReferenceAnswer}
          >
            {isReferenceAnswerVisible ? <EyeOff className="ui-icon ui-icon--action" aria-hidden="true" focusable="false" /> : <Eye className="ui-icon ui-icon--action" aria-hidden="true" focusable="false" />}
            {isReferenceAnswerVisible ? "返回作答" : "查看答案"}
            <kbd aria-hidden="true">{practiceShortcuts.reference.key}</kbd>
          </button>
        </div>
        {expectedMeasures.some((measure) => measure === null) && (
          <p role="alert">
            本题包含当前编辑器暂不支持的节奏，暂时无法完成作答。
          </p>
        )}
      </PracticeFrame>
    </div>
  );
}
