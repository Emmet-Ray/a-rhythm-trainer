import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { bubbles } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 气泡升起
  ["qqeq", "C", 3, 5, 6, 5, 3],
  ["eqsq", "Am", 6, 5, 3, 1, 2, 3, 5, 6],
  ["eses", "F", 4, 6, 8, 6, 5, 4, 3, 5, 4, 6, 5, 6],
  ["sesq", "G", 7, 5, 7, 9, 7, 5, 4, 3, 2, 3, 2],
  // 连续四等分
  ["ssss", "C", 3, 5, 6, 5, 2, 3, 5, 3, 1, 2, 3, 5, 8, 6, 5, 3],
  ["ssss", "Am", 6, 5, 6, 8, 9, 8, 7, 6, 5, 3, 5, 6, 8, 5, 3, 5],
  ["ssss", "F", 4, 6, 5, 4, 3, 4, 5, 6, 8, 9, 10, 8, 6, 5, 4, 3],
  ["eseq", "G7", 2, 5, 7, 5, 4, 2, 3, 2, 0],
  // 停顿与回弹
  ["sqss", "Am", 3, 5, 6, 5, 8, 9, 8, 7, 6, 5, 3, 5, 6],
  ["sess", "Dm", 4, 6, 8, 9, 8, 6, 4, 6, 5, 4, 2, 3, 4, 6],
  ["ssss", "G", 7, 5, 7, 9, 8, 7, 5, 4, 3, 2, 3, 4, 5, 7, 5, 2],
  ["seqq", "C", 3, 5, 6, 5, 3, 2, 1, 1],
];

const id = "sixteenth";
const score = createPracticeMusic("汽水气泡", 64, bars, [
  { measure: 0, title: "气泡升起" },
  { measure: 4, title: "连续四等分" },
  { measure: 8, title: "停顿与回弹" },
], {
  key: 60, lead: ["马林巴", 12, .78],
  lines: [
    { voice: ["原声贝斯", 32, .75],
      pattern: [[0, 1.5, 0, .43], [2, 1.5, "fifth", .38]] },
    { voice: ["弦乐拨奏", 45, .7], from: 1,
      pattern: [[1, .4, "chord", .51], [3, .35, "chord", .52]],
      answer: [[1, .3, 1, .34], [2, .4, 2, .36], [3, .6, 3, .4]] },
    { voice: ["电钢琴", 4, .47], from: 4, until: 8,
      pattern: [[0, 3, "chord", .57]] },
  ],
});

export const sixteenth = {
  id, title: "四平均", description: "一拍四下，均匀等分",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [4, 6, 7, 9, 10, 11, 12, ...turns(15, 35), ...turns(37, 92), 95, 96, 97, ...turns(99, 142)],
  ...studyScene(id, score.music.title, "day", "plain", bubbles),
};
