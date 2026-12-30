import { useId } from "react";
import { Keyboard, X } from "lucide-react";
import { durationKeys, dictationKeys } from "../practice/useDictationShortcuts";
import { practiceShortcuts } from "../practice/usePracticeShortcuts";
import type { ExerciseContext, PracticeRecord } from "../practice-records/PracticeRecord";

export default function PracticeShortcutHelp({ mode, source }: {
  mode: PracticeRecord["mode"];
  source?: ExerciseContext["source"];
}) {
  const id = useId();
  const groups: { name: string; items: { label: string; key: string }[] }[] = [];
  if (mode === "tapping") {
    groups.push({ name: "击拍与试听", items: [
      practiceShortcuts.practice, practiceShortcuts.listen, practiceShortcuts.stop, { label: "击拍", key: "空格" },
    ] });
  } else {
    groups.push(
      { name: "播放", items: [
        { ...practiceShortcuts.listen, label: "播放题目" }, practiceShortcuts.answer, practiceShortcuts.stop,
      ] },
      { name: "核对答案", items: [practiceShortcuts.verify, practiceShortcuts.reference] },
      { name: "小节", items: [
        practiceShortcuts.scope,
        { label: "选择小节", key: "1–9" },
        { label: "上／下一小节", key: "← →" },
      ] },
      { name: "音符输入", items: [
        { label: "全、二、四、八、十六分音符", key: Object.values(durationKeys).join(" ") },
        { label: "对应休止符", key: "Shift + 音符键" },
        { label: "切换末尾附点", key: dictationKeys.dot },
        { label: "小三连", key: dictationKeys.triplet },
      ] },
      { name: "删除与清空", items: [
        { label: "删除末尾", key: dictationKeys.remove },
        { label: "清空当前小节", key: dictationKeys.clear },
      ] },
    );
  }
  groups.push({ name: "速度", items: [
    { label: "调速 1 BPM", key: "↑ ↓" },
    { label: "调速 5 BPM", key: "Shift + ↑ / ↓" },
  ] });
  if (source === "preset") groups.push({ name: "切换题目", items: [practiceShortcuts.previous, practiceShortcuts.next] });
  if (source === "random") groups.push({ name: "切换题目", items: [{ ...practiceShortcuts.next, label: "换一题" }] });
  return <div className="practice-shortcuts text-actions">
    <button type="button" popoverTarget={id} aria-label="查看快捷键"><Keyboard className="ui-icon" aria-hidden="true" />快捷键</button>
    <div id={id} popover="auto" className="practice-shortcuts-panel" data-mode={mode} role="dialog" aria-labelledby={id + "-title"}>
      <header><h2 id={id + "-title"}>快捷键</h2><button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label="关闭快捷键"><X className="ui-icon" aria-hidden="true" /></button></header>
      {mode === "tapping" && <p>点击谱面音符或休止符设置练习起点；局部练习不计入记录。</p>}
      {groups.map(({ name, items }) => (
        <dl key={name} aria-label={name}>
          {items.map(({ label, key }) => <div key={key}><dt>{label}</dt><dd><kbd>{key}</kbd></dd></div>)}
        </dl>
      ))}
    </div>
  </div>;
}
