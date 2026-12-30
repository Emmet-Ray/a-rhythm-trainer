import { getSoundPreferences } from "../settings/soundPreferences";
import { ActionError } from "../ui/ActionError";
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, Play, Square } from "lucide-react";
import { PlaybackContext, type PlaybackGroup } from "./PlaybackGroup";
import { MetronomePlaybackContext } from "./MetronomePlayback";
import { practiceShortcuts, usePracticeShortcuts } from "./usePracticeShortcuts";
import type { RhythmElement, RhythmExercise } from "../rhythm/RhythmModel";
import { createRhythmPlaybackTimeline } from "../rhythm/RhythmTiming";
import {
  createPracticeClock,
  createMetronome,
  prepareTapSound,
  prepareMetronomeSound,
  scheduleCountIn,
  scheduleTapSound,
  type Metronome,
} from "../rhythm/RhythmAudio";

type PlaybackOption = {
  id: string;
  label: string;
  stopLabel: string;
  /** Explicit opt-in: custom exercise editors do not acquire practice shortcuts. */
  shortcut?: "listen" | "answer";
  measures: readonly (readonly RhythmElement[])[] | null;
};

/**
 * 互斥播放调用方提供的题目或草稿，不持有答案、选择或判定；候选 ID 应稳定且唯一。
 * 每次点击固定时间线；编辑不改变已排程声音，全空草稿不可开始，但活动项始终可停止。
 * BPM、播放范围或小节数量改变时，调用方用 key 重建；卸载取消排程、RAF 和异步启动并关闭音频。
 * 节拍器开关实时生效，不参与 key，也不影响预备拍和钢琴。
 */
export default function RhythmPlayback({ options, timeSignature, bpm, metronomeEnabled = true, onBusyChange, controls, onCountInChange, onStart, onPlaybackStarted, playbackGroup, showStatus = true }: {
  options: readonly PlaybackOption[];
  timeSignature: RhythmExercise["timeSignature"] | null;
  bpm: number;
  /** 可选播放范围；同组的新播放会同步停止旧播放。 */
  playbackGroup?: PlaybackGroup;
  showStatus?: boolean;
  metronomeEnabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  /** 与播放按钮成组的控制项，例如播放范围；不参与播放状态管理。 */
  controls?: ReactNode;
  /** 音频时钟给出的剩余预备拍；取消、正式播放和卸载时清空。 */
  onCountInChange?: (remaining: number | null) => void;
  onStart?: () => void;
  /** 声音准备与排程成功后通知；停止、准备失败或失效请求不会通知。 */
  onPlaybackStarted?: (source: string) => void;
}) {
  const playback = useContext(PlaybackContext);
  const releaseGlobalRef = useRef<(() => void) | null>(null);
  const releasePlaybackRef = useRef<(() => void) | null>(null);
  const metronomePlayback = useContext(MetronomePlaybackContext);
  const clearMetronomePlaybackRef = useRef<(() => void) | null>(null);
  const [status, setStatus] = useState<
    "idle" | "starting" | "countIn" | "playing" | "finished"
  >("idle");
  const [error, setError] = useState<string | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourcesRef = useRef<AudioScheduledSourceNode[]>([]);
  const metronomeRef = useRef<Metronome | null>(null);
  const metronomeEnabledRef = useRef(metronomeEnabled);
  useEffect(() => {
    metronomeEnabledRef.current = metronomeEnabled;
    metronomeRef.current?.setEnabled(metronomeEnabled);
  }, [metronomeEnabled]);
  const frameRef = useRef<number | null>(null);
  const requestRef = useRef(0);
  const activeRef = useRef<string | null>(null);
  const [playbackSource, setPlaybackSource] = useState<string | null>(null);

  const cancelPlayback = useCallback(() => {
    releaseGlobalRef.current?.();
    releaseGlobalRef.current = null;
    releasePlaybackRef.current?.();
    releasePlaybackRef.current = null;
    onCountInChange?.(null);
    clearMetronomePlaybackRef.current?.();
    clearMetronomePlaybackRef.current = null;
    metronomeRef.current?.dispose();
    metronomeRef.current = null;
    // resume 尚未完成时也能取消；旧请求恢复后不得再安排声音。
    requestRef.current += 1;
    activeRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    sourcesRef.current.forEach((source) => source.stop());
    sourcesRef.current = [];
  }, [onCountInChange]);

  useEffect(
    () => () => {
      cancelPlayback();
      const context = contextRef.current;
      contextRef.current = null;
      if (context && context.state !== "closed")
        void context.close().catch(() => {});
    },
    [cancelPlayback],
  );

  async function togglePlayback(option: PlaybackOption) {
    const source = option.id;
    if (activeRef.current === source) {
      cancelPlayback();
      setStatus("idle");
      return;
    }
    if (!timeSignature || !option.measures?.some((elements) => elements.length > 0)) return;
    // 新一轮开始前清理上一轮尚未结束的自然尾音。
    cancelPlayback();
    releaseGlobalRef.current = playback?.acquire(() => {
      cancelPlayback();
      setStatus("idle");
    }) ?? null;
    releasePlaybackRef.current = playbackGroup?.acquire(() => {
      cancelPlayback();
      setStatus("idle");
    }) ?? null;
    activeRef.current = source;
    onStart?.();
    setPlaybackSource(source);
    const request = ++requestRef.current;
    setStatus("starting");
    setError(null);
    try {
      const timeline = createRhythmPlaybackTimeline(
        option.measures,
        timeSignature,
        bpm,
      );
      const context =
        contextRef.current ?? (contextRef.current = new AudioContext());
      await Promise.all([
        context.resume(),
        prepareTapSound(context, getSoundPreferences().practice),
        prepareMetronomeSound(context, getSoundPreferences().metronome),
      ]);
      if (request !== requestRef.current) return;
      const clock = createPracticeClock(context, timeline.countInDurationMs);
      metronomeRef.current = createMetronome(
        context,
        clock,
        timeline.metronomeBpm,
        timeSignature.beats,
        timeline.durationMs,
      );
      metronomeRef.current.setEnabled(metronomeEnabledRef.current);
      timeline.countInOffsetsMs.forEach((offset, index) => {
        scheduleCountIn(
          context,
          clock.audioTimeAt(offset),
          index === 0,
          sourcesRef.current,
        );
      });
      timeline.notes.forEach((note) => {
        scheduleTapSound(
          context,
          clock.audioTimeAt(note.startOffsetMs),
          clock.audioTimeAt(note.endOffsetMs),
          sourcesRef.current,
        );
      });
      // 末尾休止符同样占时，不能以“最后一声播完”作为整题结束。
      const endsAtMs = timeline.durationMs;
      clearMetronomePlaybackRef.current = metronomePlayback?.start({
        readTimeMs: clock.readTimeMs, bpm: timeline.metronomeBpm,
        countInDurationMs: timeline.countInDurationMs,
        durationMs: endsAtMs,
      }) ?? null;
      function update() {
        if (request !== requestRef.current) return;
        const nowMs = clock.nowMs();
        if (nowMs >= endsAtMs) {
          // 声音已按各自终点归零，这里收尾，不等待采样的长尾音。
          cancelPlayback();
          setStatus("finished");
          return;
        }
        setStatus(nowMs < 0 ? "countIn" : "playing");
        const beat = timeline.countInOffsetsMs.findLastIndex(offset => nowMs >= offset);
        onCountInChange?.(nowMs < 0 && beat >= 0 ? timeline.countInOffsetsMs.length - beat : null);
        frameRef.current = requestAnimationFrame(update);
      }
      frameRef.current = requestAnimationFrame(update);
      onPlaybackStarted?.(source);
    } catch {
      if (request !== requestRef.current) return;
      cancelPlayback();
      setStatus("idle");
      setError("无法播放声音，请重试。");
    }
  }

  const isActive =
    status === "starting" || status === "countIn" || status === "playing";
  const text =
    status === "starting"
      ? "准备中"
      : status === "countIn"
        ? "预备拍"
        : status === "playing"
          ? "播放中"
          : status === "finished"
            ? "播放结束"
            : "";

  useEffect(() => {
    onBusyChange?.(isActive);
    return () => onBusyChange?.(false);
  }, [isActive, onBusyChange]);

  function playByShortcut(shortcut: PlaybackOption["shortcut"]) {
    const option = options.find(item => item.shortcut === shortcut);
    // L/A start playback; pressing the same key again neither stops nor counts another listen.
    if (option && activeRef.current !== option.id) void togglePlayback(option);
  }
  const shortcutsEnabled = options.some(option => option.shortcut);
  usePracticeShortcuts({
    listen: shortcutsEnabled ? () => playByShortcut("listen") : undefined,
    answer: shortcutsEnabled ? () => playByShortcut("answer") : undefined,
    stop: shortcutsEnabled ? () => {
      if (activeRef.current === null) return;
      cancelPlayback();
      setStatus("idle");
    } : undefined,
  });

  return (
    <div className="rhythm-playback design-system">
      <div className="rhythm-playback-toolbar">
        <div className="rhythm-playback-controls">
          <div className="rhythm-playback-buttons">
            {options.map((option) => {
              const playing = isActive && playbackSource === option.id;
              const shortcut = option.shortcut ? practiceShortcuts[playing ? "stop" : option.shortcut] : undefined;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-action={playing ? "stop" : "play"}
                  data-source={option.id}
                  title={shortcut ? `${playing ? option.stopLabel : option.label}（${shortcut.key}）` : undefined}
                  aria-keyshortcuts={shortcut?.key}
                  disabled={!playing && (!timeSignature || !option.measures?.some((elements) => elements.length > 0))}
                  onClick={() => void togglePlayback(option)}
                >
                  {playing ? status === "starting" ? <LoaderCircle className="ui-icon ui-icon--action" aria-hidden="true" focusable="false" /> : <Square className="ui-icon ui-icon--stop" aria-hidden="true" focusable="false" /> : <Play className="ui-icon ui-icon--action" aria-hidden="true" focusable="false" />}
                  {playing ? status === "starting" ? "准备中" : option.stopLabel : option.label}
                  {shortcut && <kbd aria-hidden="true">{shortcut.key}</kbd>}
                </button>
              );
            })}
          </div>
          {controls}
        </div>
      </div>
      {showStatus && !onCountInChange && <span className="rhythm-playback-status" role="status">{text}</span>}
      {error && <ActionError message={error} />}
    </div>
  );
}
