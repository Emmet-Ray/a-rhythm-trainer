import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { ripples } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 枝头
  ["qqqq", "C", 3, 5, 8, 5],
  ["qqqq", "Am", 6, 5, 3, 1],
  ["qqfq", "F", 4, 6, 8, 6, 5, 4],
  ["qfqq", "G", 5, 7, 5, 3, 2, 5],
  // 长短短
  ["ffff", "C", 3, 5, 8, 5, 3, 2, 3, 5, 6, 8, 7, 5],
  ["ffff", "Am", 6, 8, 5, 6, 5, 3, 3, 5, 6, 5, 3, 1],
  ["ffff", "F", 4, 6, 8, 8, 6, 5, 4, 5, 6, 6, 5, 4],
  ["fffq", "G7", 2, 5, 7, 7, 5, 4, 3, 2, 3, 2],
  // 隔枝应答
  ["efqf", "Am", 6, 8, 6, 5, 3, 5, 3, 5, 6],
  ["eeff", "Em", 7, 5, 3, 5, 7, 5, 7, 9, 7, 5],
  ["feff", "F", 6, 8, 8, 5, 4, 4, 6, 5, 4, 3, 2],
  ["ffqq", "G7", 2, 5, 3, 4, 5, 4, 2, 5],
  // 展翅
  ["ffff", "C", 3, 5, 8, 5, 3, 2, 3, 5, 8, 9, 8, 7],
  ["ffff", "Dm", 6, 4, 2, 4, 6, 8, 9, 8, 6, 5, 4, 2],
  ["ffff", "G", 2, 5, 7, 7, 5, 9, 8, 7, 5, 4, 2, 7],
  ["fqqq", "C", 8, 5, 3, 5, 3, 1],
];

const id = "eighth-sixteenths";
const score = createPracticeMusic("鸟儿的问候", 72, bars, [
  { measure: 0, title: "枝头" },
  { measure: 4, title: "长短短" },
  { measure: 8, title: "隔枝应答" },
  { measure: 12, title: "展翅" },
], {
  key: 65, lead: ["长笛", 73, .63],
  lines: [
    { voice: ["木琴", 13, .58], from: 2,
      pattern: [[0, .4, 1, .38], [2, .5, 3, .32]],
      answer: [[1, .36, 3, .36], [3, .4, 2, .32]] },
    { voice: ["低音提琴", 43, .56],
      pattern: [[0, 1.7, 0, .43], [2, 1.8, "fifth", .39]] },
    { voice: ["尼龙吉他", 24, .78], from: 1,
      pattern: [[0, 1.8, "chord", .58], [2, 1.5, "chord", .44]],
      answer: [[0, 1.4, 1, .39], [1, 1.4, 2, .33], [2, 1.6, 3, .42]] },
  ],
});

export const eighthSixteenths = {
  id, title: "前八后十六", description: "一拍三下，长、短、短",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    12, 13, 16, 17, 18, ...turns(22, 65), 67,
    69, 70, 71, ...turns(73, 90), ...turns(92, 102), ...turns(105, 143),
  ],
  ...studyScene(id, score.music.title, "day", "plank", ripples(183, 218, 126, 23, 0xd2ffff)),
};
