import { partNotes } from "../../game/audio/KeyboardScore";
import { hitsFromParts, type MusicPart, type MultipartScore } from "../../game/core/MultipartScore";
import { createMusicMelody } from "../../game/core/MusicScore";
import type { RhythmElement, RhythmExercise } from "../../rhythm/RhythmModel";
import { rhythmPatterns } from "../../rhythm/RhythmPatterns";
import { generalUserFile } from "./audio/generalUser";

const figure = (id: typeof rhythmPatterns[number]["id"]) => rhythmPatterns.find(p => p.id === id)!.events;
const eighth = { kind: "note", noteValue: "eighth" } as const;
const figures: Record<string, readonly RhythmElement[]> = {
  q: [{ kind: "note", noteValue: "quarter" }],
  e: figure("two-eighths"), s: figure("four-sixteenths"),
  f: figure("eighth-two-sixteenths"), b: figure("two-sixteenths-eighth"),
  d: figure("dotted-eighth-sixteenth"), r: figure("sixteenth-dotted-eighth"),
  x: figure("small-syncopation"), t: [{ kind: "triplet", notes: [eighth, eighth, eighth] }],
};

// Relative to C major. A separate bass and close inversions keep the top voice clear.
const chords = {
  C: [36, 48, 52, 55], F: [41, 48, 53, 57], G: [43, 47, 50, 55],
  Am: [45, 48, 52, 57], Dm: [38, 50, 53, 57], Em: [40, 47, 52, 55],
  C6: [36, 52, 55, 57], Cmaj7: [36, 52, 55, 59], Fmaj7: [41, 48, 52, 57],
  Am7: [45, 48, 52, 55], Dm7: [38, 48, 53, 57], Em7: [40, 50, 55, 59],
  G7: [43, 47, 50, 53], E7: [40, 50, 52, 56], Gsus: [43, 48, 50, 55],
};
// One rhythm letter per beat, one scale degree per attack (1 = tonic, 8 = octave).
export type StudyBar = readonly [string, keyof typeof chords, ...number[]];
const degree = (n: number) => 12 * Math.floor((n - 1) / 7) + [0, 2, 4, 5, 7, 9, 11][(n + 6) % 7];

type Voice = readonly [name: string, program: number, gain: number, bank?: number];
// 0 = bass, 1..3 = voiced chord tones. Drum events use MIDI keys.
type Stroke = readonly [beat: number, length: number, tone: 0 | 1 | 2 | 3 | "fifth" | "chord", velocity: number];
type Line = { voice: Voice; pattern: readonly Stroke[]; answer?: readonly Stroke[]; from?: number; until?: number };
export type Arrangement = {
  lead: Voice; key: number; lines: readonly Line[];
  drums?: { from: number; hits: readonly (readonly [beat: number, key: number, velocity: number])[] };
};
export function createPracticeMusic(title: string, bpm: number, bars: readonly StudyBar[],
  sections: MultipartScore["sections"], arrangement: Arrangement) {
  const { lead: [name, program, gain, bank], key, lines, drums } = arrangement;
  const exercise: RhythmExercise = {
    timeSignature: { beats: 4, beatType: 4 },
    measures: bars.map(([pattern], i) => {
      if (pattern.length !== 4) throw Error(`${title} 第 ${i + 1} 小节需要四拍`);
      return { elements: [...pattern].flatMap(code => {
        if (!Object.hasOwn(figures, code)) throw Error(`${title} 未知节奏型 ${code}`);
        return figures[code];
      }) };
    }),
  };
  const phrases = bars.map(([, , ...notes]) => notes.map(n => key + degree(n)));
  const melody = createMusicMelody(exercise, phrases, beat => {
    const pulse = Math.round(beat * 12) % 48;
    const accent = pulse === 0 ? .76 : pulse === 24 ? .71 : pulse % 12 === 0 ? .67 : .59;
    return accent + .035 * Math.sin(beat * Math.PI / 8);
  });
  const lead: MusicPart = { id: "melody", name, preset: { kind: "melodic", program, bank }, gain, notes: partNotes(melody) };
  const accompaniment: MusicPart[] = lines.map(({ voice, pattern, answer, from = 0, until = bars.length }, i) => ({
    id: `line-${i}`, name: voice[0], preset: { kind: "melodic", program: voice[1], bank: voice[3] }, gain: voice[2],
    notes: partNotes(bars.flatMap(([, chord], bar) => {
      if (bar < from || bar >= until) return [];
      const tones = chords[chord].map(n => key - 60 + n);
      const strokes = answer && bar % 2 ? answer : pattern;
      const last = bar === bars.length - 1;
      // Sustain the cadence instead of repeating the accompaniment under the last note.
      return strokes.flatMap(([offset, duration, tone, velocity]) => {
        if (last && offset > 2) return [];
        const midi = tone === "fifth" ? tones[0] + 7 : tone === "chord" ? tones[1] : tones[tone];
        const level = bar < 2 || bar >= bars.length - 4 ? .78 : 1;
        return [{ beat: bar * 4 + offset, duration: last && offset === 2 ? 1.96 : duration,
          midi, additionalMidis: tone === "chord" ? tones.slice(2) : [], gain: velocity * level }];
      });
    })),
  }));
  if (drums) accompaniment.push({
    id: "drums", name: "轻打击乐", preset: { kind: "drums", program: 0 }, gain: .54,
    notes: partNotes(bars.flatMap((_, bar) => bar < drums.from || bar >= bars.length - 2 ? [] :
      drums.hits.map(([offset, midi, velocity]) => ({ beat: 4 * bar + offset, duration: .1, midi, gain: velocity })))),
  });
  const music: MultipartScore = {
    title, recommendedBpm: bpm, credit: `GPT-6.3 Astra 原创 · 主旋律由你演奏（${name}）`,
    soundFont: { file: generalUserFile, gain: 1.2 }, bars: bars.map(() => 4), sections,
    parts: [lead, ...accompaniment], hits: hitsFromParts([lead]),
  };
  return { exercise, music };
}

/** 连续反转形成稳定的细分折线。包含首尾两个落点。 */
export function turns(first: number, last: number) {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
