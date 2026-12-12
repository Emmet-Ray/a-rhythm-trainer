import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { steam } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 推门
  ["qqeq", "Fmaj7", 6, 8, 7, 6, 5],
  ["eqqq", "Em7", 3, 5, 7, 5, 3],
  ["qxex", "Dm7", 4, 6, 8, 9, 8, 6, 5, 4, 2],
  ["xqxq", "G7", 2, 5, 7, 5, 4, 3, 2, 2],
  // 短长短
  ["xxxx", "Cmaj7", 3, 5, 8, 7, 5, 3, 2, 3, 5, 6, 5, 3],
  ["xxxx", "Am7", 6, 8, 3, 5, 6, 8, 7, 6, 5, 3, 5, 6],
  ["xxxx", "Dm7", 4, 6, 8, 9, 8, 6, 5, 4, 2, 4, 6, 4],
  ["xxeq", "G7", 2, 5, 7, 9, 7, 5, 4, 2, 5],
  // 错位问答
  ["xqfx", "Em7", 3, 5, 7, 9, 8, 7, 5, 7, 5, 3],
  ["bxxq", "Am7", 5, 6, 8, 9, 8, 6, 6, 5, 3, 3],
  ["xxbx", "Dm7", 4, 6, 8, 8, 6, 5, 4, 2, 4, 6, 4, 2],
  ["exxq", "G7", 2, 5, 7, 5, 7, 9, 7, 4, 2],
  // 打烊
  ["xxxx", "Fmaj7", 6, 8, 5, 4, 6, 8, 9, 8, 7, 6, 5, 4],
  ["xxxx", "Em7", 3, 5, 7, 9, 7, 5, 3, 5, 3, 5, 7, 5],
  ["xxxx", "Dm7", 4, 6, 8, 6, 4, 2, 2, 4, 6, 8, 5, 4],
  ["xqqq", "C6", 3, 5, 8, 6, 5, 1],
];

const id = "small-syncopation";
const score = createPracticeMusic("街角咖啡馆", 78, bars, [
  { measure: 0, title: "推门" },
  { measure: 4, title: "短长短" },
  { measure: 8, title: "错位问答" },
  { measure: 12, title: "打烊" },
], {
  key: 63, lead: ["电钢琴", 4, 1.12],
  lines: [
    { voice: ["指弹贝斯", 33, .67],
      pattern: [[0, 1.25, 0, .44], [1.5, .44, "fifth", .39], [2, 1.4, 0, .45]],
      answer: [[0, 1.7, 0, .45], [2, 1.25, "fifth", .41]] },
    { voice: ["爵士吉他", 26, .66], from: 1,
      pattern: [[0, 1.65, "chord", .68], [2.5, .73, "chord", .54]],
      answer: [[1, 1.4, "chord", .64], [3, .8, "chord", .54]] },
    { voice: ["暖弦乐", 49, .35], from: 6, until: 12,
      pattern: [[0, 3.95, "chord", .46]] },
  ],
  drums: { from: 2, hits: [[0, 36, .38], [1, 37, .32], [2, 36, .28], [3, 37, .3]] },
});

export const smallSyncopation = {
  id, title: "小切分", description: "一拍三下，短、长、短",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    4, 6, 7, 13, 14, 15, ...turns(17, 22),
    24, 25, 26, ...turns(28, 71), 73, 74, 75, ...turns(77, 91),
    ...turns(93, 105), ...turns(107, 112), ...turns(114, 152),
  ],
  ...studyScene(id, score.music.title, "dusk", "plank", steam),
};
