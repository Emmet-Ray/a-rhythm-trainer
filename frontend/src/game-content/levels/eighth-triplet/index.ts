import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { glints } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 信号
  ["eeqq", "Dm7", 4, 6, 8, 6, 4, 2],
  ["ttqq", "G7", 2, 5, 7, 9, 7, 5, 4, 5],
  ["eett", "Cmaj7", 3, 5, 7, 5, 3, 5, 6, 8, 5, 3],
  ["ttee", "Am7", 6, 8, 5, 3, 5, 6, 8, 7, 6, 5],
  // 二与三
  ["etet", "Dm7", 4, 6, 8, 6, 5, 4, 2, 4, 6, 8],
  ["tete", "G7", 9, 7, 5, 4, 2, 5, 7, 5, 3, 2],
  ["etet", "Cmaj7", 3, 5, 7, 5, 3, 2, 3, 5, 6, 8],
  ["tete", "Am7", 9, 8, 6, 5, 3, 3, 5, 6, 8, 6],
  // 星图
  ["eett", "Fmaj7", 6, 8, 9, 10, 9, 8, 6, 5, 4, 3],
  ["ttee", "Em7", 3, 5, 7, 9, 7, 5, 3, 2, 3, 5],
  ["ette", "Dm7", 4, 6, 8, 6, 4, 2, 4, 6, 8, 6],
  ["teet", "G7", 5, 7, 5, 4, 2, 3, 2, 0, 2, 5],
  // 回信
  ["etet", "Dm7", 4, 6, 8, 6, 5, 4, 2, 4, 6, 8],
  ["tete", "G7", 9, 7, 5, 4, 2, 5, 7, 9, 7, 5],
  ["etet", "Cmaj7", 3, 5, 7, 5, 3, 2, 3, 5, 6, 8],
  ["teqq", "C6", 8, 6, 5, 3, 2, 5, 1],
];

const id = "eighth-triplet";
const score = createPracticeMusic("星星的对话", 76, bars, [
  { measure: 0, title: "信号" },
  { measure: 4, title: "二与三" },
  { measure: 8, title: "星图" },
  { measure: 12, title: "回信" },
], {
  key: 58, lead: ["爵士钢琴", 0, 1],
  lines: [
    { voice: ["原声贝斯", 32, .68],
      pattern: [[0, 1.85, 0, .49], [2, 1.75, "fifth", .43]],
      answer: [[0, .88, 0, .43], [1, .8, 1, .35], [2, 1.75, "fifth", .41]] },
    { voice: ["爵士吉他", 26, .74], from: 2,
      pattern: [[1, .58, "chord", .66], [3, .6, "chord", .61]],
      answer: [[0, 1.6, "chord", .56], [2, .76, "chord", .62]] },
    { voice: ["颤音琴", 11, .45], from: 8, until: 12,
      pattern: [[0, 1.75, 2, .4], [2, 1.75, 3, .36]] },
  ],
  drums: { from: 4, hits: [[1, 44, .26], [3, 44, .26]] },
});

export const eighthTriplet = {
  id, title: "二平均与三连音混合", description: "二等分与三等分交替",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    2, 3, 4, ...turns(7, 12), ...turns(16, 34), ...turns(36, 40),
    ...turns(42, 55), ...turns(57, 75), ...turns(77, 149),
  ],
  ...studyScene(id, score.music.title, "night", "stone", glints([130, 50], [354, 77], [381, 90], [308, 52], [238, 73])),
};
