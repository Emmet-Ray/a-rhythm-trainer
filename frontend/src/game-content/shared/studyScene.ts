import type { GameImageAsset } from "../../game/core/GameAsset";
import type { OrbitTheme } from "../../game/rendering/OrbitTheme";
import type { OrbitVisualTimeline } from "../../game/rendering/OrbitBackdrop";
import type { RoadMaterial } from "../../game/rendering/OrbitRoad";
import type { BallAppearance, BallDecoration } from "../../game/rendering/PixelBallArt";

// Same two travellers throughout the day. Readable silhouettes even without hue.
const leaf = [
  "LLLL", "BLLLLHHB", "BLLLHHHHBB", "BLLHHLHHBB", "BBHHHLHHHBBS", "BBHHLHHLBBBS",
  "SBHHLHLBBBBS", "SBHLHLBBBBSS", "SBLHLBBBSS", "SLHLBBBSSC", "SLBBBSSC", "SSCC",
];
const sun = [
  "BLLB", "BBLHHLLB", "BLHHHHLLBB", "BHHHHHHLLB", "BLHHHHHHHLLB", "LLHHHHHHHLLB",
  "BLLHHHHHLLBB", "BBLLHHHLLBBS", "BBLLLLBBBC", "BBBBBBBBCC", "SBBBBBCC", "SSCC",
];
const bubble = [
  "LLLL", "LLHHLLLB", "LHHLLBBBBL", "LHLBBBBBBL", "LHBBBBBBBBLL", "LLBBBBBBBSBL",
  "LBBBBBBBSBBL", "LBBBBBBSBCHL", "LBBBBSSCHL", "BSSSSSCHLB", "BLLCCHLB", "BCLB",
];
const wave = [
  "BBBB", "LLLBBBBB", "LLLBBBHHHB", "LLBBHHHLLH", "LBBBHHLLBBHB", "BBBBHLLBBBBB",
  "BBBHHLBBBSSS", "BBHHLBBBSSLL", "HHLLBBSSLL", "LLBBBSLLHC", "SSSSLLCC", "SSCC",
];
const moon = [
  "LLLL", "LHHHBBBB", "LHHBBBBBBB", "HHHBBBBBBB", "LHHHBBBBBBLB", "LHHHBBBBBLHB",
  "BLHHHBBBBBLB", "BLLHHHHBBBBS", "BLLHHHHHHL", "SBLLHHHHLB", "SBBLLLLC", "SSCC",
];
const star = [
  "BBBB", "BBBLHBBB", "BBBLHHBBBB", "BBBLHHBBBB", "BBBLHHHLLBBB", "BLLHHHHHHHLL",
  "BBLLHHHHLLBB", "BBBLLHHLLBBS", "BBBLHHLBBS", "SSBLHLBBSC", "SSBLBBSC", "SSCC",
];

type Colors = [number, number, number, number, number];
function ball(pattern: string[], [S, B, L, H, C]: Colors) {
  return { pattern, palette: { S, B, L, H, C }, guide: H };
}
const sunrise = ball(sun, [0x9c362a, 0xee6532, 0xffad39, 0xfff395, 0xff9b70]);
const silver = ball(moon, [0x1a2765, 0x3755ac, 0x6fcaff, 0xecffff, 0x95acff]);
type Chapter = {
  name: string; balls: BallAppearance; decoration: BallDecoration;
  road: [number, number, number, number]; dim: number;
};
const chapters = {
  dawn: { name: "清晨", dim: .23, road: [0x17273a, 0x345363, 0xffd492, 0xfff7cb], decoration: "wet-glint",
    balls: { primary: ball(leaf, [0x08535a, 0x02967e, 0x4ee4a8, 0xddffb0, 0x6df4e3]), warm: sunrise } },
  day: { name: "午后", dim: .27, road: [0x191c3b, 0x363656, 0xffbf80, 0xfff8c1], decoration: "pulse",
    balls: { primary: ball(bubble, [0x114a9a, 0x008eaf, 0x5cffe4, 0xf3ffed, 0x69caff]),
      warm: ball(sun, [0xa12948, 0xf74c50, 0xff9b32, 0xfff588, 0xffb891]) } },
  dusk: { name: "黄昏", dim: .18, road: [0x1c203a, 0x303657, 0xffb493, 0xfff4ae], decoration: "ripple",
    balls: { primary: ball(wave, [0x174581, 0x197ec7, 0x4ce2fa, 0xe0ffff, 0x72ecc3]),
      warm: ball(sun, [0xa12b57, 0xe94257, 0xff7841, 0xffdb61, 0xffaa8a]) } },
  night: { name: "夜晚", dim: .12, road: [0x14172f, 0x42456a, 0x95cde2, 0xffedb1], decoration: "stardust",
    balls: { primary: silver, warm: ball(star, [0x863955, 0xe97131, 0xffb636, 0xfffbb2, 0xffc788]) } },
  finale: { name: "终章", dim: .22, road: [0x19182d, 0x413e56, 0xffc690, 0xffffdb], decoration: "duet",
    balls: { primary: silver, warm: sunrise } },
} satisfies Record<string, Chapter>;

export function studyScene(id: string, title: string, chapter: keyof typeof chapters,
  geometry: RoadMaterial["geometry"], drawPixels: OrbitVisualTimeline["drawPixels"]) {
  const { name, balls, decoration, road, dim } = chapters[chapter];
  const [shadow, face, edge, mark] = road;
  const frames = chapter === "finale" ? ["dawn", "day", "dusk", "night"] : ["scene"];
  const images: GameImageAsset[] = frames.map(frame => ({
    url: `/assets/game/levels/${id}/${frame}.png`, width: 480, height: 270, scale: 1,
    source: `frontend/src/game-content/levels/${id}/art/scene.px.js`, output: `scenes/${frame}.png`,
  }));
  const view = ({ url }: GameImageAsset) => ({ image: url, cropX: .18, cropY: .5 });
  const visualTheme: OrbitTheme = {
    id: `study-${id}`, title: `${name} · ${title}`, description: title, material: "pixel", stage: shadow,
    pixelEnvironment: { ...view(images[0]), dimOpacity: dim },
    ballAppearance: { outline: 0x10182c, ...balls }, ballDecoration: decoration,
    roadMaterial: {
      ...(geometry === "asphalt"
        ? { geometry, reflections: { reflection: 0x63728f, glint: 0x94a7b6 } }
        : { geometry }),
      palette: { shadow, face, edge, mark }, joint: shadow, landing: mark, finishMark: mark, signPlate: false,
    },
  };
  const visualTimeline: OrbitVisualTimeline = {
    theme: visualTheme.id, drawPixels,
    scenes: [{ measure: 0, ...view(images[0]) }, ...images.slice(1).map((image, i) =>
      ({ measure: (i + 1) * 4, transitionMeasures: .25, ...view(image) }))],
  };
  return { chapter: name, images, visualTheme, visualTimeline };
}
