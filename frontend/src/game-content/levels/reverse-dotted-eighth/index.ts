import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { ripples } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 远灯
  ["qqqq", "Am", 3, 6, 8, 7],
  ["eqdq", "F", 6, 5, 4, 6, 8, 6],
  ["rqqr", "C", 3, 5, 8, 7, 5, 3],
  ["qrrq", "G", 2, 4, 5, 7, 5, 2],
  // 短长
  ["rrrr", "Am", 3, 6, 5, 8, 7, 6, 5, 3],
  ["rrrr", "F", 4, 6, 6, 8, 9, 8, 6, 4],
  ["rrrr", "C", 3, 5, 5, 8, 5, 3, 2, 1],
  ["rrrq", "G7", 2, 5, 7, 4, 3, 2, 5],
  // 迎浪转向
  ["drdr", "F", 6, 8, 6, 5, 4, 3, 4, 6],
  ["rdrd", "C", 5, 8, 5, 3, 2, 1, 3, 5],
  ["rrdd", "Dm", 4, 6, 8, 9, 8, 6, 5, 4],
  ["ddrq", "G7", 2, 5, 7, 4, 3, 2, 5],
  // 靠岸
  ["rrrr", "Am", 3, 6, 5, 8, 7, 6, 6, 8],
  ["rrrr", "F", 6, 10, 9, 8, 6, 5, 4, 6],
  ["rrrr", "G", 5, 7, 9, 7, 5, 4, 2, 5],
  ["rqqq", "Am", 6, 8, 7, 5, 6],
];

const id = "reverse-dotted-eighth";
const score = createPracticeMusic("归航", 74, bars, [
  { measure: 0, title: "远灯" },
  { measure: 4, title: "短长" },
  { measure: 8, title: "迎浪转向" },
  { measure: 12, title: "靠岸" },
], {
  key: 57, lead: ["手风琴", 21, 1.07],
  lines: [
    { voice: ["尼龙吉他", 24, .7],
      pattern: [[0, 1.1, 0, .47], [1, .85, 2, .34], [2, 1.1, "fifth", .41], [3, .88, 3, .32]] },
    { voice: ["曼陀林", 25, .45, 16], from: 3, until: 14,
      pattern: [[0, .5, 3, .39], [1, .5, 2, .35], [2, .82, 1, .32]],
      answer: [[0, 1.2, "chord", .6], [2, 1.55, "chord", .62]] },
    { voice: ["大提琴", 42, .35], from: 4,
      pattern: [[0, 3.7, 0, .36]] },
  ],
});

export const reverseDottedEighth = {
  id, title: "反小附点", description: "一拍两下，短长 1:3",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    6, 9, 11, 12, 15, 16,
    19, 21, 25, 27,
    29, 31, 33, 35,
    37, 38, 39, 40, 42, 44, 46,
    48, 50, 52, ...turns(56, 60),
    62, 63, ...turns(65, 70), 72, 73, 74, 75, 77,
    79, 80, 82, 85, 87,
    89, 91, 93, 95,
    97, 99, 101, 103,
    105, 107, 109, 110,
  ],
  ...studyScene(id, score.music.title, "dusk", "stone", ripples(343, 187, 74, 36, 0xffdda4)),
};
