import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { drifting } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 林间脚步
  ["eeee", "C", 3, 5, 6, 5, 2, 3, 5, 3],
  ["eeee", "F", 4, 6, 8, 6, 5, 4, 3, 4],
  ["eeee", "Am", 6, 8, 7, 6, 5, 3, 2, 1],
  ["eeee", "G", 2, 5, 4, 3, 2, 0, 1, 2],
  // 树影
  ["eeee", "Em", 3, 5, 7, 5, 6, 7, 9, 7],
  ["eeee", "Am", 8, 6, 5, 6, 3, 5, 6, 8],
  ["eeee", "Dm", 9, 8, 6, 4, 2, 4, 6, 8],
  ["eeee", "G7", 7, 9, 8, 7, 5, 4, 3, 2],
  // 林间空地
  ["eeee", "C", 3, 5, 6, 5, 2, 3, 5, 8],
  ["eeee", "F", 8, 9, 10, 8, 6, 5, 4, 3],
  ["eeee", "G", 2, 5, 7, 5, 4, 2, 7, 0],
  ["eeeq", "C", 1, 3, 5, 3, 2, 1, 1],
];

const id = "eighth";
const score = createPracticeMusic("林间漫步", 72, bars, [
  { measure: 0, title: "林间脚步" },
  { measure: 4, title: "树影" },
  { measure: 8, title: "林间空地" },
], {
  key: 62, lead: ["尼龙吉他", 24, 1],
  lines: [
    { voice: ["低音提琴", 43, .57],
      pattern: [[0, 1.5, 0, .42], [2, 1, "fifth", .35]] },
    { voice: ["弦乐拨奏", 45, .66], from: 2,
      pattern: [[1, .48, 2, .44], [3, .6, 3, .42]],
      answer: [[1, .55, "chord", .53], [2, .6, 3, .34]] },
    { voice: ["电钢琴", 4, .52], from: 4,
      pattern: [[0, 3.8, "chord", .58]] },
  ],
});

export const eighth = {
  id, title: "二平均", description: "一拍两下，均匀等分",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 0, endMeasure: 4 },
  twirlTiles: [...turns(2, 32), ...turns(34, 64), ...turns(66, 80), ...turns(82, 94)],
  ...studyScene(id, score.music.title, "dawn", "plank", drifting(121, 45, 167, 153, 0xffed86)),
};
