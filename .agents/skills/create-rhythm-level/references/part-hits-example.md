# 同一份乐谱，选择不同练习声部

这段虚构的钢琴谱中，右手奏主旋律，左手奏低音。按[练习声部约定](../../../../docs/GAME_MUSIC.md#练习声部)在制作时选择其中一条。以下导入路径以 `frontend/level-packs/levels/<id>/score.ts` 为例。

```ts
import { hitsFromParts, type MultipartScore, type MusicPart } from "../../../src/game/core/MultipartScore";
import { generalUserFile, generalUserPresets } from "../../../src/game-content/shared/audio/generalUser";

const melody: MusicPart = {
  id: "upper", name: "右手旋律", preset: generalUserPresets.piano,
  notes: [
    { id: "a", beat: 0, duration: 1, midi: 72, velocity: .6 },
    { id: "b", beat: 1, duration: 1, midi: 74, velocity: .6 },
    { id: "c", beat: 2, duration: 2, midi: 76, velocity: .6 },
  ],
};
const bass: MusicPart = {
  id: "lower", name: "左手低音", preset: generalUserPresets.piano,
  notes: [
    { id: "root", beat: 0, duration: 2, midi: 48, velocity: .4 },
    { id: "fifth", beat: 3, duration: 1, midi: 55, velocity: .4 },
  ],
};

const practice = melody; // 用户指定练左手时改用 bass
export const music: MultipartScore = {
  title: "声部示例", recommendedBpm: 100,
  soundFont: { file: generalUserFile, gain: 1 },
  bars: [4], sections: [],
  parts: [melody, bass],
  hits: hitsFromParts([practice]),
};
```

- 默认练旋律，击拍拍位为 `[0, 1, 2]`。最后一个旋律音保持两拍，拍位 3 的低音自动响起。
- 指定练左手，击拍拍位为 `[0, 3]`。拍位 2 是左手休止，右手仍自动奏出旋律。
- 两种编排在拍位 0 都只由玩家触发选中的声部，另一声部自动演奏。示范均演奏完整五个音。

切换练习声部后要按新击拍重算[路线](../SKILL.md#路线)。右手版可用默认转速。左手版两击间隔 3 拍，超过默认一整圈的 2 拍。在左手版关卡入口设置 `speedChanges: [{ beat: 0, halfTurnBeats: 2 }]`，首击落地后改为 4 拍一圈，保留原谱休止。
