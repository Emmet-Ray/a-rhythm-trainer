import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { ripples } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 清晨 · 苏醒
  ["qqqq", "C", 3, 5, 2, 3],
  ["qqee", "Am", 6, 5, 3, 5, 6, 8],
  ["eeee", "F", 4, 6, 8, 6, 5, 4, 3, 4],
  ["qeqe", "G", 5, 7, 2, 4, 2, 5],
  // 午后 · 追逐
  ["eess", "C", 3, 5, 6, 5, 2, 3, 5, 3, 8, 6, 5, 3],
  ["sses", "Am", 6, 5, 6, 8, 9, 8, 7, 6, 5, 3, 5, 6, 5, 3],
  ["ffbb", "F", 4, 6, 8, 8, 6, 5, 4, 2, 4, 6, 4, 2],
  ["fbfb", "G7", 2, 5, 7, 7, 5, 4, 3, 2, 3, 4, 5, 7],
  // 黄昏 · 归航
  ["ddrr", "F", 6, 8, 6, 5, 4, 3, 4, 6],
  ["drdr", "C", 5, 8, 5, 3, 2, 1, 3, 5],
  ["xxdr", "Dm", 4, 6, 8, 9, 8, 6, 5, 4, 2, 4],
  ["xxex", "G7", 2, 5, 7, 9, 7, 5, 4, 2, 0, 2, 5],
  // 夜晚 · 回望
  ["tttt", "C", 3, 5, 8, 9, 8, 6, 5, 3, 5, 3, 2, 1],
  ["etet", "Am", 6, 8, 7, 6, 5, 3, 5, 6, 5, 3],
  ["tete", "G7", 2, 5, 7, 9, 7, 5, 4, 2, 7, 5],
  ["teqq", "C", 3, 5, 8, 5, 3, 2, 1],
];

const id = "comprehensive";
const score = createPracticeMusic("从黎明到繁星", 84, bars, [
  { measure: 0, title: "清晨 · 苏醒" },
  { measure: 4, title: "午后 · 追逐" },
  { measure: 8, title: "黄昏 · 归航" },
  { measure: 12, title: "夜晚 · 回望" },
], {
  key: 60, lead: ["钢琴", 0, 1],
  lines: [
    { voice: ["钢琴低音", 0, .7], until: 4,
      pattern: [[0, 1.85, 0, .44], [2, 1.75, "fifth", .36]] },
    { voice: ["弦乐", 48, .43],
      pattern: [[0, 3.85, "chord", .52]] },
    { voice: ["指弹贝斯", 33, .62], from: 4, until: 12,
      pattern: [[0, 1.12, 0, .48], [2, 1.45, "fifth", .39]] },
    { voice: ["弦乐拨奏", 45, .68], from: 4, until: 8,
      pattern: [[1, .4, "chord", .65], [3, .4, "chord", .6]] },
    { voice: ["吉他", 24, .66], from: 8, until: 12,
      pattern: [[0, 1.26, 1, .4], [1, .9, 2, .35], [2, 1.7, "chord", .6]] },
    { voice: ["竖琴", 46, .72], from: 12,
      pattern: [[0, 1.8, 0, .46], [1, 1, 1, .35], [2, 1.7, 2, .4], [3, .88, 3, .36]] },
  ],
  drums: { from: 4, hits: [[0, 36, .31], [1, 37, .27], [2, 36, .28], [3, 37, .27]] },
});

export const comprehensive = {
  id, title: "综合挑战", description: "细分、附点、切分与三连音串联",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 0, endMeasure: 16 },
  twirlTiles: [
    8, 9, 10, ...turns(12, 18), 20, 21, 23, 24,
    ...turns(26, 62), ...turns(64, 74), 76, 77, 79,
    81, 82, ...turns(84, 89), ...turns(91, 97), 99,
    ...turns(101, 142), ...turns(144, 148),
  ],
  ...studyScene(id, score.music.title, "finale", "plain", ripples(231, 146, 90, 35, 0xfff4db)),
};
