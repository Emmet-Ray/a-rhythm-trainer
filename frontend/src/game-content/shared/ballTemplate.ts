import type { BallAppearance, PixelBallTemplate } from "../../game/rendering/PixelBallArt";

/** 已验收的 14×14 宝石切面。O 轮廓、S 阴影、B 主体、L 亮面、H 高光、C 冷反光；点为透明。
 * 经典外观同时提供所有像素双球共用的轮廓遮罩。
 */
export const ballTemplate = {
  rows: [
    "....OOOOOO....",
    "...OOLLLBOO...",
    "..OBLLLLLBBO..",
    ".OBLHHLLLLBBO.",
    "OOLLLLLLLLBBOO",
    "OLLLLLLBBBBBBO",
    "OBLLLBBBBBBBBO",
    "OBBBBBBBBBBSBO",
    "OSBBBBBBBBSSBO",
    "OOSBBBBBBSSCOO",
    ".OSSBBBBSSSSO.",
    "..OSSBBSSSSO..",
    "...OOSSSSOO...",
    "....OOOOOO...."
  ],
  outline: 0x14232a,
  primary: { S: 0x326867, B: 0x58a69a, L: 0x9cd9bd, H: 0xdcebc8, C: 0x81929d },
  warm: { S: 0x815435, B: 0xbb874d, L: 0xe4b877, H: 0xf1dfae, C: 0x81929d },
} as const satisfies PixelBallTemplate;

// Filled cyan and a yellow annulus with a dark center stay distinct in grayscale.
export const contrastBalls = {
  outline: 0x060812,
  primary: {
    palette: { S: 0x00559e, B: 0x00bdff, L: 0x84efff, H: 0xffffff, C: 0xb4faff },
    guide: 0xa4faff,
  },
  warm: {
    palette: { S: 0x181322, B: 0xffed16, L: 0xfffa87, H: 0xffffff, C: 0xffc000 },
    pattern: [
          "LLLL",
        "LLHHHHLL",
       "LHHBBBBBBL",
       "LHBSSSSBBB",
      "LHBSSSSSSBBC",
      "LBBSSSSSSBBC",
      "BBBSSSSSSBBC",
      "BBBSSSSSSBBC",
       "BBBSSSSBBC",
       "BBBBBBBBCC",
        "BBBBBBCC",
          "CCCC",
    ],
    guide: 0xfff553,
  },
} as const satisfies BallAppearance;
