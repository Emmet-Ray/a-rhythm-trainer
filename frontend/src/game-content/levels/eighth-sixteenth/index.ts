import { createPracticeMusic, turns, type StudyBar } from "../../shared/practiceMusic";
import { glints } from "../../shared/studyEffects";
import { studyScene } from "../../shared/studyScene";

const bars: StudyBar[] = [
  // 起步
  ["eeqq", "Am7", 6, 3, 5, 6, 8, 6],
  ["eesq", "Dm7", 4, 6, 8, 9, 8, 6, 5, 4, 2],
  ["esee", "Em7", 3, 5, 7, 5, 7, 9, 8, 7, 5, 3],
  ["sesq", "Am7", 6, 5, 6, 8, 7, 6, 5, 3, 5, 6, 8],
  // 碗池折返
  ["eses", "Fmaj7", 6, 8, 9, 8, 7, 6, 5, 4, 3, 4, 5, 6],
  ["sese", "G", 7, 5, 7, 9, 7, 5, 4, 3, 2, 3, 2, 5],
  ["eses", "Am7", 6, 8, 7, 6, 5, 3, 5, 6, 8, 6, 5, 3],
  ["sese", "C6", 3, 5, 6, 5, 2, 3, 5, 3, 2, 1, 3, 5],
  // 换脚
  ["sees", "Dm7", 2, 4, 6, 5, 4, 6, 8, 9, 8, 6, 5, 4],
  ["eses", "Em7", 3, 5, 7, 5, 7, 9, 8, 7, 9, 7, 5, 3],
  ["ssee", "Fmaj7", 6, 8, 6, 5, 4, 6, 5, 6, 8, 9, 10, 8],
  ["eesq", "E7", 7, 3, 2, 3, 5, 6, 7, 5, 3],
  // 落地
  ["eses", "Am7", 6, 8, 9, 8, 7, 6, 5, 3, 5, 6, 5, 3],
  ["sese", "Dm7", 4, 6, 5, 4, 2, 4, 6, 5, 4, 3, 2, 4],
  ["eses", "G7", 7, 5, 7, 9, 7, 5, 4, 3, 2, 0, 2, 4],
  ["seqq", "Am", 6, 5, 6, 3, 5, 6, 8, 6],
];

const id = "eighth-sixteenth";
const score = createPracticeMusic("滑板少年", 76, bars, [
  { measure: 0, title: "起步" },
  { measure: 4, title: "碗池折返" },
  { measure: 8, title: "换脚" },
  { measure: 12, title: "落地" },
], {
  key: 58, lead: ["清音电吉他", 27, 1],
  lines: [
    { voice: ["指弹贝斯", 33, .65],
      pattern: [[0, .8, 0, .5], [1.5, .3, "fifth", .37], [2, .9, 0, .44]],
      answer: [[0, .45, 0, .46], [1, .38, 0, .31], [2, .65, "fifth", .39], [3.5, .36, "fifth", .33]] },
    { voice: ["电钢琴", 4, .7], from: 1,
      pattern: [[0, 1.3, "chord", .57], [2.5, .8, "chord", .51]],
      answer: [[1, .6, "chord", .6], [3, .75, "chord", .56]] },
    { voice: ["弱音电吉他", 28, .57], from: 6, until: 12,
      pattern: [[1, .28, 2, .36], [2, .26, 3, .36], [3, .33, 2, .41]] },
  ],
  drums: { from: 2, hits: [[0, 36, .39], [1, 38, .27], [2, 36, .34], [3, 38, .32], [3.5, 42, .22]] },
});

export const eighthSixteenth = {
  id, title: "二平均与四平均混合", description: "两下与四下交替",
  category: "rhythm" as const, creatorModel: "GPT-6.3 Astra",
  ...score,
  exampleRange: { startMeasure: 4, endMeasure: 6 },
  twirlTiles: [
    2, 3, 4, ...turns(7, 14), ...turns(17, 35), ...turns(38, 60),
    ...turns(62, 128), ...turns(131, 153), ...turns(155, 171),
  ],
  ...studyScene(id, score.music.title, "day", "asphalt", glints([41, 86], [96, 139], [419, 134])),
};
