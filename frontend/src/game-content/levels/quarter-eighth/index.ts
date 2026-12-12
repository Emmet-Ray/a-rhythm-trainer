import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { ripples } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 蹬踏
  ["qqqq", "C", 5, 3, 2, 5],
  ["eeee", "Am", 6, 8, 7, 6, 5, 3, 5, 6],
  ["qeqe", "F", 6, 5, 4, 3, 4, 6],
  ["eqeq", "G", 7, 5, 2, 4, 3, 2],
  // 滑行与加速
  ["eqqq", "Em", 3, 5, 7, 5, 3],
  ["eqeq", "Am", 6, 8, 5, 3, 8, 6],
  ["qqee", "Dm", 4, 6, 8, 9, 8, 6],
  ["eqeq", "G7", 7, 5, 4, 2, 0, 5],
  // 过桥
  ["qeqq", "C", 5, 3, 8, 9, 8],
  ["eqeq", "F", 6, 8, 5, 4, 6, 8],
  ["qeqe", "G", 9, 7, 5, 4, 2, 7],
  ["qeqq", "C", 8, 5, 3, 2, 1],
];

const id = "quarter-eighth";
const score = createPracticeMusic("骑上单车", 78, bars, [
  { measure: 0, title: "蹬踏" },
  { measure: 4, title: "滑行与加速" },
  { measure: 8, title: "过桥" },
], {
  key: 60, lead: ["木吉他", 25, 1],
  lines: [
    { voice: ["指弹贝斯", 33, .55],
      pattern: [[0, 1.6, 0, .46], [2, 1.4, "fifth", .37]],
      answer: [[0, 1, 0, .4], [1, .48, "fifth", .3], [2, 1.6, 0, .43]] },
    { voice: ["尼龙吉他", 24, .66], from: 1,
      pattern: [[1, .6, "chord", .62], [3, .6, "chord", .52]],
      answer: [[0, .96, "chord", .51], [2, .75, 2, .3], [3, .75, 3, .37]] },
  ],
  drums: { from: 4, hits: [[0, 36, .3], [1, 37, .27], [2, 36, .23], [3, 37, .32]] },
});

export const quarterEighth = {
  id, title: "四分与二平均混合", description: "一下与两下交替",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 0, endMeasure: 4 },
  twirlTiles: [
    ...turns(5, 12), 15, 17, 18, 19, 20, 22, 23,
    26, 30, 31, 33, 34, ...turns(39, 43),
    45, 46, 50, 53, 54, 56, 57,
    61, 63, 64, 66, 67,
  ],
  ...studyScene(id, score.music.title, "dawn", "asphalt", ripples(204, 155, 165, 22, 0xfffbe3)),
};
