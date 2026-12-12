import { createPracticeMusic, type StudyBar } from "../../shared/practiceMusic";
import { drifting } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 初醒
  ["qqqq", "C", 3, 5, 2, 3],
  ["qqqq", "Am", 6, 5, 3, 1],
  ["qqqq", "F", 4, 6, 5, 4],
  ["qqqq", "G", 2, 3, 5, 7],
  // 窗帘升起
  ["qqqq", "Am", 8, 6, 5, 3],
  ["qqqq", "Em", 5, 7, 9, 7],
  ["qqqq", "F", 6, 8, 7, 6],
  ["qqqq", "Gsus", 5, 4, 2, 5],
  // 晨光
  ["qqqq", "C", 3, 5, 2, 3],
  ["qqqq", "Dm", 4, 6, 8, 6],
  ["qqqq", "G7", 5, 2, 4, 7],
  ["qqqq", "C", 8, 5, 3, 1],
];

const id = "quarter";
const score = createPracticeMusic("第一缕阳光", 60, bars, [
  { measure: 0, title: "初醒" },
  { measure: 4, title: "窗帘升起" },
  { measure: 8, title: "晨光" },
], {
  key: 60, lead: ["钢琴", 0, 1],
  lines: [
    { voice: ["弦乐", 48, .43], from: 2,
      pattern: [[0, 3.8, "chord", .48]] },
    { voice: ["钢琴低音", 0, .72],
      pattern: [[0, 1.8, 0, .41], [2, 1.5, "fifth", .32]],
      answer: [[0, 3.6, 0, .35]] },
    { voice: ["竖琴", 46, .58], from: 4, until: 10,
      pattern: [[0, 1.3, 1, .38], [1, 1, 2, .32], [2, 1.7, 3, .4]] },
  ],
});

export const quarter = {
  id, title: "均匀四分", description: "一拍一下，稳住基本拍",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 0, endMeasure: 4 },
  twirlTiles: [],
  ...studyScene(id, score.music.title, "dawn", "plank", drifting(72, 58, 116, 100, 0xffecb3)),
};
