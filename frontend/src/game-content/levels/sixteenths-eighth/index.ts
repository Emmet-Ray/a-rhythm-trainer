import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { drifting } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 树洞
  ["qqqq", "Em", 3, 5, 7, 5],
  ["eqeq", "Am", 6, 8, 7, 6, 5, 3],
  ["bqqb", "Dm", 2, 4, 6, 4, 6, 8, 6, 4],
  ["qbbq", "G", 5, 7, 5, 2, 4, 3, 2, 2],
  // 短短长
  ["bbbb", "Em", 3, 5, 7, 9, 7, 5, 3, 2, 3, 5, 7, 5],
  ["bbbb", "Am", 5, 6, 8, 6, 5, 3, 1, 2, 1, 3, 5, 6],
  ["bbbb", "Dm", 2, 4, 6, 8, 6, 5, 4, 2, 4, 6, 4, 2],
  ["bbeq", "G", 2, 5, 7, 7, 5, 4, 3, 2, 5],
  // 跳上枝头
  ["bfbq", "C", 1, 3, 5, 5, 3, 2, 3, 5, 8, 5],
  ["fbeb", "Am", 6, 8, 5, 3, 5, 6, 8, 6, 5, 3, 1],
  ["bbfb", "F", 4, 6, 8, 6, 5, 4, 3, 4, 5, 6, 5, 4],
  ["qbfq", "G7", 2, 4, 5, 7, 9, 7, 5, 2],
  // 藏好松果
  ["bbbb", "Em", 3, 5, 7, 9, 7, 5, 3, 5, 7, 7, 9, 7],
  ["bbbb", "Dm", 8, 6, 4, 6, 4, 2, 2, 4, 6, 8, 10, 8],
  ["bbbb", "G", 9, 7, 5, 7, 5, 4, 3, 2, 3, 4, 5, 7],
  ["bbqq", "C", 8, 5, 3, 3, 2, 1, 5, 1],
];

const id = "sixteenths-eighth";
const score = createPracticeMusic("松鼠快跑", 76, bars, [
  { measure: 0, title: "树洞" },
  { measure: 4, title: "短短长" },
  { measure: 8, title: "跳上枝头" },
  { measure: 12, title: "藏好松果" },
], {
  key: 62, lead: ["单簧管", 71, .77],
  lines: [
    { voice: ["弦乐拨奏", 45, .74],
      pattern: [[0, .7, 0, .48], [1, .55, "chord", .62], [2, .7, "fifth", .44], [3, .6, "chord", .61]] },
    { voice: ["巴松", 70, .43], from: 4, until: 12,
      pattern: [[0, 1.2, 1, .34], [2, .8, 2, .3]],
      answer: [[1, .6, 3, .36], [3, .55, 1, .32]] },
    { voice: ["钢琴", 0, .67], from: 2,
      pattern: [[0, 1.75, "chord", .54], [2, 1.5, 3, .27]],
      answer: [[0, 2, 0, .36], [2, 1.25, "chord", .55]] },
  ],
});

export const sixteenthsEighth = {
  id, title: "前十六后八", description: "一拍三下，短、短、长",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    5, 6, 8, 9, 12, 13, 16, 17, 18,
    ...turns(20, 25), ...turns(27, 70), ...turns(73, 80), ...turns(82, 88),
    ...turns(90, 104), ...turns(107, 111), ...turns(113, 154),
  ],
  ...studyScene(id, score.music.title, "day", "plank", drifting(121, 46, 113, 127, 0xffea71)),
};
