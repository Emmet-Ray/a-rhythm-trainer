import { createPracticeMusic, type StudyBar } from "../../shared/practiceMusic";
import { ripples } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 扬帆
  ["qqqq", "F", 6, 5, 4, 1],
  ["eqqq", "C", 3, 5, 8, 5, 3],
  ["dqqd", "Dm", 4, 6, 8, 9, 8, 6],
  ["qddq", "G7", 5, 4, 2, 3, 0, 2],
  // 长短
  ["dddd", "F", 6, 8, 6, 5, 4, 3, 4, 6],
  ["dddd", "C", 5, 8, 5, 3, 2, 1, 3, 5],
  ["dddd", "Dm", 4, 6, 8, 9, 8, 6, 5, 4],
  ["dddq", "G7", 2, 5, 7, 4, 3, 2, 5],
  // 迎风转向
  ["edqd", "Am", 6, 8, 7, 6, 5, 3, 5],
  ["ddqe", "Em", 7, 3, 5, 7, 9, 7, 5],
  ["dqde", "F", 6, 8, 9, 8, 6, 5, 4],
  ["dqed", "G", 2, 5, 7, 5, 4, 3, 2],
  // 乘浪
  ["dddd", "F", 6, 8, 6, 5, 4, 3, 4, 8],
  ["dddd", "Dm", 9, 10, 9, 8, 6, 4, 2, 4],
  ["dddd", "G7", 5, 7, 9, 7, 5, 4, 2, 7],
  ["dqqq", "C", 8, 5, 3, 2, 1],
];

const id = "dotted-eighth";
const score = createPracticeMusic("海上帆船", 72, bars, [
  { measure: 0, title: "扬帆" },
  { measure: 4, title: "长短" },
  { measure: 8, title: "迎风转向" },
  { measure: 12, title: "乘浪" },
], {
  key: 60, lead: ["手风琴", 21, .93],
  lines: [
    { voice: ["原声贝斯", 32, .6],
      pattern: [[0, 1.5, 0, .46], [2, 1.6, "fifth", .42]] },
    { voice: ["木吉他", 25, .75], from: 1,
      pattern: [[1, .85, "chord", .65], [3, .76, "chord", .58]],
      answer: [[0, .8, 1, .38], [1, .9, 2, .39], [2, 1.6, 3, .42]] },
    { voice: ["弦乐", 48, .37], from: 6, until: 14,
      pattern: [[0, 3.85, "chord", .47]] },
  ],
});

export const dottedEighth = {
  id, title: "小附点", description: "一拍两下，长短 3:1",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    6, 10, 11, 15, 18,
    20, 23, 24, 26, 28,
    30, 32, 34, 36,
    38, 40, 42, 44,
    46, 48, 50, 53, 54, 55,
    59, 61, 63, 65, 66, 67, 68,
    71, 72, 73, 75, 77, 78, 79, 81,
    83, 85, 87, 89,
    91, 93, 95, 97,
    99, 101, 103, 105,
  ],
  ...studyScene(id, score.music.title, "dusk", "plank", ripples(345, 159, 69, 83, 0xffe79d)),
};
