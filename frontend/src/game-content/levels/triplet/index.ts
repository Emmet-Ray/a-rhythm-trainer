import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { ripples } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 湖心
  ["qqqq", "C", 3, 5, 6, 5],
  ["qqqq", "Em", 3, 2, 3, 5],
  ["qtqt", "F", 6, 8, 6, 5, 4, 4, 5, 6],
  ["tqtq", "Gsus", 5, 8, 2, 4, 5, 4, 2, 5],
  // 均匀三等分
  ["tttt", "C", 3, 5, 8, 9, 8, 6, 5, 3, 5, 3, 2, 1],
  ["tttt", "Am", 3, 5, 6, 8, 6, 5, 6, 5, 3, 5, 6, 8],
  ["tttt", "F", 4, 6, 8, 9, 10, 8, 6, 5, 4, 3, 4, 6],
  ["tttq", "G7", 5, 7, 9, 8, 7, 5, 4, 3, 2, 5],
  // 月影
  ["qtqt", "Am", 6, 8, 6, 5, 3, 3, 5, 6],
  ["tqtq", "Em", 5, 7, 9, 7, 9, 7, 5, 3],
  ["tqtt", "F", 4, 6, 8, 6, 4, 5, 6, 8, 6, 5],
  ["ttqq", "G7", 2, 5, 4, 3, 2, 0, 2, 5],
  // 入梦
  ["tttt", "C", 3, 5, 8, 9, 8, 6, 5, 3, 5, 7, 8, 9],
  ["tttt", "Dm", 9, 8, 6, 4, 6, 8, 6, 4, 2, 2, 4, 6],
  ["tttt", "G", 5, 7, 9, 8, 7, 5, 4, 3, 2, 7, 5, 2],
  ["tqqq", "C", 3, 5, 8, 5, 3, 1],
];

const id = "triplet";
const score = createPracticeMusic("月光摇篮", 66, bars, [
  { measure: 0, title: "湖心" },
  { measure: 4, title: "均匀三等分" },
  { measure: 8, title: "月影" },
  { measure: 12, title: "入梦" },
], {
  key: 62, lead: ["钢琴", 0, 1],
  lines: [
    { voice: ["竖琴", 46, .66],
      pattern: [[0, 1.7, 0, .45], [1, 1.3, 1, .36], [2, 1.5, 2, .34], [3, .95, 3, .39]],
      answer: [[0, 1.85, 0, .41], [2, 1.75, "chord", .62]] },
    { voice: ["弦乐", 48, .42], from: 2,
      pattern: [[0, 3.92, "chord", .55]] },
    { voice: ["大提琴", 42, .43], from: 6, until: 14,
      pattern: [[0, 1.9, 0, .43], [2, 1.8, "fifth", .35]] },
  ],
});

export const triplet = {
  id, title: "三连音", description: "一拍三下，三等分",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    11, 12, ...turns(14, 19), 21, 22, 23, ...turns(25, 69),
    72, 73, 74, ...turns(77, 81), 83, 84, 85, 87, 88, 89,
    ...turns(92, 102), ...turns(106, 143),
  ],
  ...studyScene(id, score.music.title, "night", "plain", ripples(39, 188, 68, 46, 0xc8f4ff)),
};
