import { PracticeReturn } from "../navigation/PracticeReturn";
import { useQuery } from "@tanstack/react-query";
import { practiceProgressOptions, type RecordSummary } from "../practice-records/practiceRecordStorage";
import { AsyncStatus } from "../ui/AsyncStatus";
import { useAssistantPageContext } from "../assistant/assistantContext";
import { Suspense, useEffect, useSyncExternalStore, useLayoutEffect, useRef, type UIEvent } from "react";
import { presetCatalogStore } from "../exercises/presetCatalogStore";
import { workspaceModule } from "../exercise-workspace/workspaceModules";
import { LoadingPlaceholder } from "../ui/LoadingPlaceholder";
import { ArrowRight, Check } from "lucide-react";
import { PracticeHeading } from "../exercise-workspace/PracticeHeading";
import { useBrowsingState } from "../navigation/usePageNavigation";
import { Link, useParams } from "react-router";
import {
  practiceModes,
  type PracticeTopic,
  findPresetQuestion,
  type PresetQuestion,
} from "../exercises/presetCatalog";
import NotFoundPage from "./NotFoundPage";
import { PresetQuestionNavigation } from "../exercise-workspace/PresetQuestionNavigation";

// 预设列表不加载训练组件及 VexFlow，进入具体题目后才加载。
const PracticeWorkspace = workspaceModule.Component;

export default function PresetPracticePage() {
  const { questionId } = useParams();
  const state = useSyncExternalStore(presetCatalogStore.subscribe, presetCatalogStore.getSnapshot, presetCatalogStore.getSnapshot);
  useEffect(() => { void presetCatalogStore.load(); }, []);
  useAssistantPageContext(state.status !== "ready" ? { page: "preset_catalog", description: "预设题库读取状态。",
    state: { status: state.status } } : state.catalog.topics.length === 0 ? { page: "preset_catalog", description: "预设题库为空。", state: { status: "ready", topics: [] } } : null);
  if (state.status === "idle" || state.status === "loading") return <LoadingPlaceholder label="正在读取题库…" />;
  if (state.status === "error") return (
    <div className="design-system practice-page">
      <title>题库读取失败 · 节奏训练</title>
      <PracticeReturn />
      <h1>预设练习</h1>
      <div className="custom-storage-error">
        <p role="alert">{state.message}</p>
        <button type="button" onClick={() => void presetCatalogStore.load(true)}>重新读取题库</button>
      </div>
    </div>
  );
  const presetTopics = state.catalog.topics;
  if (questionId !== undefined) return <PresetExercisePage questionId={questionId} presetTopics={presetTopics} />;
  if (presetTopics.length === 0) return (
    <div className="design-system practice-page">
      <title>预设练习 · 节奏训练</title>
      <PracticeReturn />
      <h1>预设练习</h1>
      <p role="status">题库暂时没有练习。</p>
    </div>
  );

  return <PresetLibrary presetTopics={presetTopics} />;
}

function PresetLibrary({ presetTopics }: { presetTopics: PracticeTopic[] }) {
  const [selectedMode, setSelectedMode] = useBrowsingState<"tapping" | "dictation">("preset:mode", "tapping");
  const [topicId, setTopicId] = useBrowsingState("preset:topic", presetTopics[0].id);
  const groups = presetTopics.map(({ id, title, modes }) => ({
    id, title, questions: modes.find(group => group.mode === selectedMode)?.questions ?? [],
  }));
  const targets = groups.flatMap(group => group.questions.map(question => ({
    source: "preset" as const, exerciseId: question.id, exercise: question.exercise, mode: selectedMode,
  })));
  const query = useQuery(practiceProgressOptions(targets));
  const progress = new Map(query.data?.map((record, index) => [targets[index].exerciseId, presetProgress(record)]));
  const topics = groups.map(group => {
    const total = group.questions.length;
    const passed = group.questions.filter(question => progress.get(question.id)?.passed).length;
    return { ...group, count: query.data && total ? `${passed}/${total}` : "", complete: total > 0 && passed === total };
  });
  const topic = topics.find(item => item.id === topicId) ?? topics[0];
  const { questions } = topic;
  const progressStatus = query.error ? "read-error" : query.data ? "available" : "loading";
  useAssistantPageContext({ page: "preset_catalog", description: "预设练习目录，仅提供当前分类的前50题，不包含谱面。同题同谱面任一轮击拍通过或听写全部答对即为已通过。",
    state: { mode: selectedMode, topic: { id: topic.id, title: topic.title },
      topics: topics.slice(0, 50).map(({ id, title }) => ({ id, title })), totalTopics: topics.length,
      progressStatus,
      questions: questions.slice(0, 50).map(question => ({ id: question.id, title: question.title,
        achievement: progressStatus === "available" ? progress.get(question.id)?.status ?? null : null })),
      totalQuestions: questions.length, truncated: questions.length > 50 || topics.length > 50 } });
  const [topicScrollRef, onTopicScroll] = useListScroll("preset:topic-scroll", "topics");
  const [questionScrollRef, onQuestionScroll] = useListScroll("preset:question-scroll", `${topic.id}:${selectedMode}`);

  return (
    <div className="design-system preset-library">
      <title>预设练习 · 节奏训练</title>
      <PracticeReturn />
      <header className="page-heading preset-heading">
        <h1>预设练习</h1>
        {query.error ? <div role="alert" className="preset-progress-error text-actions">
          {query.data ? "练习进度更新失败" : "练习进度读取失败"}
          <button type="button" onClick={() => void query.refetch()}>重试</button>
        </div> : <AsyncStatus pending={query.isFetching} initial={!query.data} label="正在读取练习进度…" />}
      </header>
      <div className="preset-browser">
        <nav className="preset-topics" aria-label="练习主题" ref={topicScrollRef} onScroll={onTopicScroll} tabIndex={0}>
          {topics.map((item, index) => (
            <button key={item.id} type="button" aria-current={topic.id === item.id ? "true" : undefined}
              aria-controls="preset-questions" onClick={() => setTopicId(item.id)}>
              <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <span>{item.title}</span>
              {item.questions.length > 0 && <span className="preset-topic-count" aria-label={item.count ? `通过 ${item.count}` : undefined}>
                {item.complete ? <Check className="ui-icon" aria-hidden="true" /> : item.count}
              </span>}
            </button>
          ))}
        </nav>
        <label className="preset-topic-select">
          <span>练习主题</span>
          <select value={topic.id} onChange={event => setTopicId(event.target.value)}>
            {topics.map((item, index) => (
              <option key={item.id} value={item.id}>{`${String(index + 1).padStart(2, "0")}${item.count ? ` （${item.count}）` : ""}  ${item.title}`}</option>
            ))}
          </select>
        </label>
        <section id="preset-questions" className="preset-questions" aria-labelledby="preset-topic-title">
          <header className="preset-question-heading">
            <h2 id="preset-topic-title">{topic.title}</h2>
            <div className="topic-modes" role="group" aria-label="训练方式">
              {practiceModes.filter(mode => mode.available).map(mode => (
                <button key={mode.id} type="button" aria-pressed={selectedMode === mode.id}
                  aria-controls="preset-question-list" onClick={() => setSelectedMode(mode.id)}>
                  {mode.label}
                </button>
              ))}
            </div>
          </header>
          <section id="preset-question-list" className="preset-question-scroll" aria-label="题目列表"
            ref={questionScrollRef} onScroll={onQuestionScroll} tabIndex={0}>
            <ul className="question-list navigation-list">
              {questions.map(question => (
                <PresetQuestionRow key={question.id} question={question} progress={progress.get(question.id)} />
              ))}
            </ul>
            {questions.length === 0 && <p className="empty-questions" role="status">该主题暂时没有{practiceModes.find(mode => mode.id === selectedMode)?.label}题目。</p>}
          </section>
        </section>
      </div>
    </div>
  );
}

// 目录只看历史上是否通过过。听写全部答对就通过，查看答案不影响目录进度。
function presetProgress(record: RecordSummary | null) {
  if (!record?.attemptCount) return { status: "未练习", action: "开始练习", passed: 0, attempts: 0, updatedAt: null } as const;
  const passed = record.mode === "tapping" ? record.passedCount : record.completedCount;
  return {
    status: passed > 0 ? "已通过" : "练习中",
    action: passed > 0 ? "再次练习" : "继续练习",
    passed, attempts: record.attemptCount, updatedAt: record.updatedAt,
  } as const;
}

function lastPracticeDate(updatedAt: string) {
  const now = new Date();
  const date = new Date(updatedAt);
  if (date.toDateString() === now.toDateString()) return "今天";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "昨天";
  const year = date.getFullYear() === now.getFullYear() ? "" : `${date.getFullYear()}年`;
  return `${year}${date.getMonth() + 1}月${date.getDate()}日`;
}

function PresetQuestionRow({ question, progress }: {
  question: PresetQuestion;
  progress?: ReturnType<typeof presetProgress>;
}) {
  return <li>
    <Link className="question-link" to={`/preset/${question.id}`}>
      <div className="question-copy">
        <div className="preset-question-title">
          <h3>{question.title}</h3>
          {progress && <span className="preset-status" data-status={progress.status}>{progress.status}</span>}
        </div>
        {progress?.updatedAt && <div className="preset-stats">
          <span>练习 {progress.attempts} 次</span>
          {progress.passed > 0 && <span>通过 {progress.passed} 次</span>}
          <time dateTime={progress.updatedAt}>上次练习 {lastPracticeDate(progress.updatedAt)}</time>
        </div>}
      </div>
      <span className="question-action">{progress?.action ?? "进入练习"} <ArrowRight className="ui-icon" aria-hidden="true" focusable="false" /></span>
    </Link>
  </li>;
}

/** 新访问继承最近浏览位置；切换内容时归零，历史返回使用原快照。 */
function useListScroll(field: string, content: string) {
  const ref = useRef<HTMLElement>(null);
  const [position, setPosition] = useBrowsingState(field, { content, top: 0 });
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = position.content === content ? position.top : 0;
  }, [content, position]);
  function onScroll(event: UIEvent<HTMLElement>) {
    const top = event.currentTarget.scrollTop;
    if (position.content !== content || position.top !== top) setPosition({ content, top });
  }
  return [ref, onScroll] as const;
}

function PresetExercisePage({ questionId, presetTopics }: { questionId: string; presetTopics: PracticeTopic[] }) {
  const selected = findPresetQuestion(questionId, presetTopics);
  const questions = selected?.topic.modes.find(group => group.mode === selected.mode)?.questions ?? [];
  const index = questions.findIndex(question => question.id === questionId);
  const reference = (question: typeof questions[number] | undefined) => question ? { id: question.id, title: question.title } : null;
  useAssistantPageContext(selected ? { page: "preset_practice", description: "预设练习题目页，导航范围是同主题、同模式的题组。",
    state: { mode: selected.mode, topic: { id: selected.topic.id, title: selected.topic.title },
      question: reference(selected.question), position: index + 1, totalQuestions: questions.length,
      previous: reference(questions[index - 1]), next: reference(questions[index + 1]) } } : null);
  if (!selected) return <NotFoundPage isQuestion />;
  const modeLabel = practiceModes.find(mode => mode.id === selected.mode)!.label;

  return (
    <div className="design-system practice-page">
      <title>{`${selected.question.title} · ${modeLabel}`}</title>
      <PracticeHeading backTo="/preset" backLabel="预设练习" title={selected.question.title}
        history={(selected.mode === "tapping" || selected.mode === "dictation") ? { context: { source: "preset", exerciseId: questionId, title: selected.question.title }, exercise: selected.question.exercise, mode: selected.mode } : undefined}>
        <PresetQuestionNavigation questionId={questionId} questions={selected.topic.modes.find(group => group.mode === selected.mode)!.questions} />
      </PracticeHeading>
      {selected.mode === "tapping" || selected.mode === "dictation" ? (
        <Suspense fallback={<LoadingPlaceholder workspace label="正在加载练习…" />}>
          {/* 路由参数变化不一定卸载页面，题目 key 明确结束旧题并重置配置。 */}
          <PracticeWorkspace key={selected.question.id} exercise={selected.question.exercise} mode={selected.mode}
            recordContext={{ source: "preset", exerciseId: selected.question.id, title: selected.question.title }} />
        </Suspense>
      ) : <p>该训练模式尚未开放</p>}
    </div>
  );
}
