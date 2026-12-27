import { Ear, Hand } from "lucide-react";
import { lazy, memo, Suspense, useContext, useMemo, useState } from "react";
import { ExerciseCard } from "../exercises/ExerciseCard";
import { PlaybackContext } from "../practice/PlaybackGroup";
import RhythmPlayback from "../practice/RhythmPlayback";
import { parseRhythmExercise } from "../rhythm/RhythmModel";
import type { AssistantExercise } from "./conversations";

const ExerciseDialog = lazy(() => import("./ExerciseDialog"));

export default memo(function AssistantExerciseCard({ item, saved }: { item: AssistantExercise; saved: boolean }) {
  const playback = useContext(PlaybackContext);
  const [open, setOpen] = useState(false);
  const exercise = useMemo(() => {
    try { return parseRhythmExercise(item?.exercise); }
    catch { return null; }
  }, [item]);
  if (!exercise || typeof item.id !== "string" || !item.id || typeof item.name !== "string" || !item.name
    || (item.mode !== "tapping" && item.mode !== "dictation")) {
    return <p role="status">无法读取这道练习，请让助手重新出题。</p>;
  }
  const dictation = item.mode === "dictation";
  const Icon = dictation ? Ear : Hand;
  return <>
    <ExerciseCard title={item.name} exercise={exercise} hideScore={dictation} actions={<>
      <RhythmPlayback bpm={60} showStatus={false} timeSignature={exercise.timeSignature}
        options={[{ id: item.id, label: "试听", stopLabel: "停止试听", measures: exercise.measures.map(bar => bar.elements) }]} />
      <button type="button" className="exercise-start" aria-haspopup="dialog" disabled={!saved}
        title={saved ? undefined : "回复保存后即可开始练习"}
        onClick={() => { playback?.stop(); setOpen(true); }}>
        <Icon size={16} aria-hidden="true" />{dictation ? "开始听写" : "开始击拍"}
      </button>
    </>} />
    {open && <Suspense fallback={<p role="status">正在打开练习…</p>}>
      <ExerciseDialog item={{ ...item, exercise }} onClose={() => setOpen(false)} />
    </Suspense>}
  </>;
});
