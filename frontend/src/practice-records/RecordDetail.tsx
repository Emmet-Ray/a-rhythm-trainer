import { lockModalScroll } from "../ui/modalScroll";
import { useRetainedData } from "../ui/useRetainedData";
import { useQuery } from "@tanstack/react-query";
import { useAnimatedDismiss } from "../ui/useAnimatedDismiss";
import { AsyncStatus } from "../ui/AsyncStatus";
import { recordAttemptsOptions, type RecordSummary } from "./practiceRecordStorage";
import { exerciseSources } from "./PracticeRecord";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { DictationAttempt, TappingAttempt } from "./PracticeRecord";
import { tappingPrecisions } from "../settings/tappingPrecision";
import { Pagination } from "../ui/Pagination";

type ScoreModule = typeof import("../rhythm/notation/RhythmDraftScore");
let loadedScore: ScoreModule | undefined;

/** Only the heavy score is deferred; loading and retry never replace the dialog shell. */
function RecordScorePreview({ record }: { record: RecordSummary }) {
  const [state, setState] = useState<{ module?: ScoreModule; failed: boolean }>(
    () => ({ module: loadedScore, failed: false }),
  );
  const [request, setRequest] = useState(0);
  useEffect(() => {
    let active = true;
    import("../rhythm/notation/RhythmDraftScore").then(module => {
      loadedScore = module;
      if (active) setState({ module, failed: false });
    }, () => {
      if (active) setState({ failed: true });
    });
    return () => { active = false; };
  }, [request]);
  const Score = state.module?.RhythmDraftScore;
  return <div className="record-score-preview">
    {Score ? <Score measures={record.exercise.measures.map(measure => measure.elements)}
      timeSignature={record.exercise.timeSignature} showNavigation={false} />
      : state.failed ? <div className="record-preview-status">
        <p role="alert">题目预览加载失败，请重试。</p>
        <button type="button" onClick={() => {
          setState({ failed: false });
          setRequest(value => value + 1);
        }}>重试加载</button>
      </div> : <div className="record-preview-status" aria-busy="true"><AsyncStatus pending label="正在加载题目预览…" /></div>}
  </div>;
}

const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
});
function RecordTime({ value }: { value: string }) {
  const date = new Date(value);
  const label = new Intl.DateTimeFormat("zh-CN", {
    ...(date.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" as const }
      : {}),
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  return (
    <time dateTime={value} title={dateFormat.format(date)}>
      {label}
    </time>
  );
}

/** 汇总覆盖整个档案，页内尝试从旧到新，展示时反转并按服务端页大小编号。 */
export function RecordDetail({ record: summary, onClose }: { record: RecordSummary; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const query = useQuery(recordAttemptsOptions(summary.id, page));
  const data = useRetainedData(query.data, query.isFetching || query.isError);
  const record = data?.record ?? summary;
  const attempts = data?.attempts ?? [];
  const startIndex = data ? (data.page - 1) * data.pageSize : 0;
  const [tab, setTab] = useState<"attempts" | "score">("attempts");
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useAnimatedDismiss(dialog, onClose);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    const unlockScroll = lockModalScroll();
    return () => {
      element.close();
      unlockScroll();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="design-system record-drawer"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          dismiss();
      }}
    >
      <header className="record-detail-heading">
        <div>
          <h2 id={titleId}>{record.title}</h2>
          <p>
            {exerciseSources[record.source]} ·{" "}
            {record.mode === "tapping" ? "击拍练习" : "节奏听写"} ·{" "}
            全部历史 · 共 {record.attemptCount} 次，{record.mode === "tapping" ? `通过 ${record.passedCount}` : `完成 ${record.completedCount}`} 次
          </p>
        </div>
        <div className="text-actions">
          <button type="button" aria-label="关闭记录详情" onClick={dismiss}>
            <X className="ui-icon" aria-hidden="true" />
          </button>
        </div>
      </header>
      <div
        className="record-filters topic-modes"
        role="group"
        aria-label="记录详情视图"
      >
        <button
          type="button"
          aria-pressed={tab === "attempts"}
          onClick={() => setTab("attempts")}
        >
          练习明细
        </button>
        <button
          type="button"
          aria-pressed={tab === "score"}
          onClick={() => setTab("score")}
        >
          题目预览
        </button>
      </div>
      <div className="record-detail" aria-busy={tab === "attempts" && query.isFetching}>
        {tab === "attempts" && <AsyncStatus pending={query.isFetching}
          label={data ? "正在更新…（暂显示上次结果）" : "正在读取练习记录…"} />}
        {tab === "attempts" && query.error && data && <p role="alert" className="practice-record-error">
          {query.error.message}；下方保留上次结果。<button type="button" onClick={() => void query.refetch()}>重新读取</button>
        </p>}
        {tab === "score" ? (
          <RecordScorePreview record={record} />
        ) : !data ? (
          <div className="record-preview-status">
            {query.error && <p role="alert">{query.error.message}</p>}
            {query.error && <button type="button" onClick={() => void query.refetch()}>重新读取</button>}
          </div>
        ) : (
          <>
            {record.mode === "tapping" ? (
              <div className="record-table-scroll">
                <table>
                  <caption className="sr-only">击拍练习明细</caption>
                  <thead>
                    <tr>
                      <th>序号</th>
                      <th>完成时间</th>
                      <th>速度</th>
                      <th>精度</th>
                      <th>结果</th>
                      <th>命中</th>
                      <th>漏拍</th>
                      <th>误敲</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(attempts as TappingAttempt[]).toReversed()
                      .map((attempt, index) => (
                        <tr key={attempt.id}>
                          <th scope="row">
                            {startIndex + index + 1}
                          </th>
                          <td>
                            <RecordTime value={attempt.completedAt} />
                          </td>
                          <td>{attempt.bpm} BPM</td>
                          <td
                            title={`精准 ±${attempt.timingWindows.perfectMs} ms，命中 ±${attempt.timingWindows.hitMs} ms`}
                          >
                            {tappingPrecisions.find(
                              (item) =>
                                item.windows.perfectMs ===
                                  attempt.timingWindows.perfectMs &&
                                item.windows.hitMs ===
                                  attempt.timingWindows.hitMs,
                            )?.label ?? `±${attempt.timingWindows.hitMs} ms`}
                          </td>
                          <td
                            data-verdict={
                              attempt.passed ? "correct" : "incorrect"
                            }
                          >
                            {attempt.passed ? "通过" : "未通过"}
                          </td>
                          <td>
                            {attempt.hitCount}/{attempt.targetCount}
                          </td>
                          <td>{attempt.missCount}</td>
                          <td>{attempt.wrongTapCount}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <DictationAttempts attempts={attempts as DictationAttempt[]} startIndex={startIndex} />
            )}
            <Pagination page={data.page} pages={data.pages} onChange={setPage} label="练习明细分页"
              disabled={query.isFetching || query.isError} />
          </>
        )}
      </div>
    </dialog>
  );
}

function DictationAttempts({
  attempts,
  startIndex,
}: {
  attempts: readonly DictationAttempt[];
  startIndex: number;
}) {
  return (
    <div className="record-table-scroll">
      <table>
        <caption className="sr-only">听写练习明细</caption>
        <thead>
          <tr>
            <th>序号</th>
            <th>开始时间</th>
            <th>完成时间</th>
            <th>状态</th>
            <th>查看答案</th>
            <th>小节明细</th>
          </tr>
        </thead>
        <tbody>
          {attempts.toReversed()
            .map((attempt, index) => (
              <DictationAttemptRow
                key={attempt.id}
                attempt={attempt}
                index={startIndex + index}
              />
            ))}
        </tbody>
      </table>
    </div>
  );
}

function DictationAttemptRow({
  attempt,
  index,
}: {
  attempt: DictationAttempt;
  index: number;
}) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const verdicts = { unchecked: "未验证", correct: "正确", incorrect: "错误" };
  return (
    <>
      <tr>
        <th scope="row">{index + 1}</th>
        <td>
          <RecordTime value={attempt.startedAt} />
        </td>
        <td>
          {attempt.completedAt === null ? (
            "—"
          ) : (
            <RecordTime value={attempt.completedAt} />
          )}
        </td>
        <td
          data-verdict={attempt.completedAt === null ? "unchecked" : "correct"}
        >
          {attempt.completedAt === null ? "未完成" : "已完成"}
        </td>
        <td>{attempt.viewedAnswer ? "已查看" : "未查看"}</td>
        <td className="text-actions">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={`${open ? "收起" : "查看"}序号 ${index + 1} 的小节明细`}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronDown
              className="ui-icon record-detail-toggle"
              aria-hidden="true"
            />
            {open ? "收起小节" : "查看小节"}
          </button>
        </td>
      </tr>
      <tr id={detailId} hidden={!open} className="dictation-measure-row">
        <td colSpan={6}>
          {open && (
            <table>
              <caption className="sr-only">
                序号 {index + 1} 的小节明细
              </caption>
              <thead>
                <tr>
                  <th>小节</th>
                  <th>听题次数</th>
                  <th>验证次数</th>
                  <th>判定</th>
                </tr>
              </thead>
              <tbody>
                {attempt.measures.map((measure, measureIndex) => (
                  <tr key={measureIndex}>
                    <th scope="row">小节 {measureIndex + 1}</th>
                    <td>{measure.questionPlayCount} 次</td>
                    <td>{measure.verificationCount} 次</td>
                    <td data-verdict={measure.verdict}>
                      {verdicts[measure.verdict]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </td>
      </tr>
    </>
  );
}
