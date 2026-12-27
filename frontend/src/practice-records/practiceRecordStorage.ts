import { queryOptions } from "@tanstack/react-query";
import { queryClient } from "../query/queryClient";
import type { PracticeRecord, ExerciseContext } from "./PracticeRecord";
import type { RhythmExercise } from "../rhythm/RhythmModel";
import { recordKey, type RecordFilter, type RecordPeriod } from "./practiceRecords";
export type RecordSummary = Omit<PracticeRecord, "attempts"> & {
  attemptCount: number; passedCount: number; completedCount: number; independentCount: number; viewedAnswerCount: number;
};
export type AttemptPage = { record: RecordSummary; attempts: PracticeRecord["attempts"]; page: number; pages: number; total: number; pageSize: number };
export type RecordActivity = { unit: "day" | "month"; points: { date: string; count: number }[] };
export type RecordList = { records: RecordSummary[]; page: number; pages: number; total: number; pageSize: number;
  activity: RecordActivity;
  overview: { count: number; days: number; tappingCount: number; passedCount: number; passRate: number | null;
    dictationCount: number; completedCount: number; independentCount: number } };

async function request<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/local-data/records${path}`, { method, signal, cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  if (response.status === 404) throw Error("这条练习记录已被删除，请重新进入练习");
  if (response.status === 422 || response.status === 500) {
    const error = await response.json().catch(() => null);
    if (typeof error?.detail === "string") throw Error(error.detail);
  }
  if (!response.ok) throw Error("无法访问本地记录服务，请确认后端正在运行");
  return response.json();
}

/** 所有记录读取共享失效边界；写入完成后刷新活跃视图，离页缓存标为过期。 */
function refreshPracticeRecords(queryKey: string[] = ["records"]) {
  // 写入前启动的首次读取也可能尚未返回，不能把旧结果当作本次刷新。
  void queryClient.cancelQueries({ queryKey, fetchStatus: "fetching" });
  void queryClient.invalidateQueries({ queryKey });
}
export const recordTotalsOptions = () => queryOptions({
  queryKey: ["records", "totals"], queryFn: ({ signal }) => request<{ recordCount: number; attemptCount: number }>("/summary", "GET", undefined, signal),
});
export function recordListOptions(mode: RecordFilter, period: RecordPeriod, page: number, now: Date) {
  const search = recordListQuery(mode, period, page, now);
  return queryOptions({ queryKey: ["records", "list", search],
    queryFn: async ({ signal }) => ({ ...await request<RecordList>(search, "GET", undefined, signal), filter: mode, period, asOf: now.toISOString() }),
  });
}
// 单题请求允许在短暂卸载期间完成，重新挂载时 TanStack Query 能复用在途请求。
export const recordAttemptsOptions = (id: string, page: number) => queryOptions({
  queryKey: ["records", "attempts", id, page], queryFn: () => queryRecordAttempts(id, page),
});
// /progress 每批最多 50 题，按请求顺序返回。同一目录的所有批次一起更新，避免把缺失的批次当成未练习。
const progressBatchSize = 50;
async function readProgressBatch(targets: HistoryTarget[], signal?: AbortSignal) {
  const records = await request<(RecordSummary | null)[]>("/progress", "POST", { targets }, signal);
  const matches = records.length === targets.length && records.every((record, index) => {
    if (record === null) return true;
    const target = targets[index];
    return recordKey(record, record.exercise, record.mode) === recordKey(target, target.exercise, target.mode);
  });
  if (!matches) throw Error("练习进度与请求的题目不匹配，请重新读取");
  return records;
}
export const practiceProgressOptions = (targets: HistoryTarget[]) => queryOptions({
  queryKey: ["records", "progress", targets],
  queryFn: async (query) => {
    if (targets.length === 1) return readProgressBatch(targets);
    const batches = [];
    for (let i = 0; i < targets.length; i += progressBatchSize) {
      batches.push(readProgressBatch(targets.slice(i, i + progressBatchSize), query.signal));
    }
    return (await Promise.all(batches)).flat();
  },
});
function recordListQuery(mode: RecordFilter, period: RecordPeriod, page: number, now: Date) {
  const query = new URLSearchParams({ mode, page: String(page), before: now.toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (period !== "all") {
    const after = new Date(now); after.setHours(0, 0, 0, 0); after.setDate(after.getDate() - (period === "week" ? 6 : 29));
    query.set("after", after.toISOString());
  }
  return `?${query}`;
}
async function queryRecordAttempts(id: string, page: number) {
  const result = await request<AttemptPage>(`/${encodeURIComponent(id)}?page=${page}`);
  if (result.record.id !== id) throw Error("练习明细与请求的档案不匹配，请重新读取");
  return result;
}
type HistoryTarget = { source: ExerciseContext["source"]; exerciseId: string; mode: PracticeRecord["mode"]; exercise: RhythmExercise };
export function summaryAchievement(record?: RecordSummary | null) {
  if (!record) return "";
  return record.mode === "tapping" ? record.passedCount > 0 ? "已通过" : ""
    : record.independentCount > 0 ? "已独立完成" : record.completedCount > 0 ? "已完成" : "";
}

/** 每次访问只保留一份最新累计结果和一份未确认的写入。
 * 创建响应可能丢失。先按原快照重试创建，再更新到最新值，避免后端将更新当作重复创建。
 */
export function createPracticeRecordWriter() {
  let latest: PracticeRecord | null = null;
  let pending: PracticeRecord | null = null;
  let recordId: string | undefined;
  let saving = false;
  let error = "";
  const listeners = new Set<() => void>();
  const saved = new Map<string, PracticeRecord["attempts"][number]>();

  async function write(record: PracticeRecord) {
    if (!recordId) {
      const created = await request<{ id: string }>("", "POST", record);
      if (typeof created.id !== "string" || !created.id) throw Error("记录服务响应格式错误");
      recordId = created.id;
      for (const attempt of record.attempts) saved.set(attempt.id, attempt);
      refreshPracticeRecords();
      return;
    }
    const path = `/${encodeURIComponent(recordId)}/attempts`;
    for (const attempt of record.attempts) {
      // 累计函数以不可变方式更新，未变化的尝试复用原对象。
      const previous = saved.get(attempt.id);
      if (previous === attempt) continue;
      await request(previous ? `${path}/${encodeURIComponent(attempt.id)}` : path,
        previous ? "PUT" : "POST", { attempt, title: record.title, updatedAt: record.updatedAt });
      saved.set(attempt.id, attempt);
      if (previous && "viewedAnswer" in previous && "viewedAnswer" in attempt &&
          !attempt.completedAt && previous.viewedAnswer === attempt.viewedAnswer) {
        // 听题和编辑不改变题头成就或列表统计，详情仍须更新。
        refreshPracticeRecords(["records", "attempts", recordId]);
      } else {
        refreshPracticeRecords();
      }
    }
  }

  async function retry() {
    if (saving || !pending) return;
    saving = true;
    try {
      while (pending) {
        await write(pending);
        pending = pending === latest ? null : latest;
      }
      error = "";
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "无法保存练习记录";
    } finally {
      saving = false;
      for (const notify of listeners) notify();
    }
  }

  return {
    get current() { return latest; },
    save(record: PracticeRecord) {
      if (latest && (record.id !== latest.id || record.exerciseId !== latest.exerciseId ||
          record.source !== latest.source || record.mode !== latest.mode || record.exercise !== latest.exercise)) {
        throw Error("不能在同一次记录访问中切换题目");
      }
      latest = record;
      pending ??= record;
      return retry();
    },
    retry,
    getError: () => error,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
}

export async function deletePracticeRecord(id: string) {
  await request(`/${encodeURIComponent(id)}`, "DELETE"); queryClient.removeQueries({ queryKey: ["records"], type: "inactive" }); refreshPracticeRecords();
}
export async function clearPracticeRecords() {
  await request("", "DELETE"); queryClient.removeQueries({ queryKey: ["records"], type: "inactive" }); refreshPracticeRecords();
}
