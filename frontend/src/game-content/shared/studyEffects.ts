import type { OrbitVisualTimeline } from "../../game/rendering/OrbitBackdrop";

type Draw = NonNullable<OrbitVisualTimeline["drawPixels"]>;
const turn = 2 * Math.PI;

// Positions are in the original 480×270 artwork. The score clock also drives
// short practice ranges, so these details never depend on accumulated frames.
export function drifting(x: number, y: number, width: number, height: number, color: number): Draw {
  return (bar, draw) => {
    for (let i = 0; i < 9; i++) {
      const t = (i * .382 + bar / (3 + i % 3)) % 1;
      draw(x + i * 53 % width + 7 * Math.sin(turn * t), y + height * t, 1 + i % 2, 1, color, Math.sin(t * Math.PI) * .75);
    }
  };
}

export function ripples(x: number, y: number, width: number, height: number, color: number): Draw {
  return (bar, draw) => {
    for (let i = 0; i < 12; i++) {
      const t = (i * .618 + bar / (1.5 + i % 3)) % 1;
      draw(x + i * 37 % width + 8 * t, y + i * 17 % height, 2 + i % 6, 1, color, Math.sin(Math.PI * t) * .68);
    }
  };
}

export function glints(...points: [number, number][]): Draw {
  return (bar, draw) => {
    points.forEach(([x, y], i) => {
      const a = Math.max(0, Math.cos(turn * (bar / 2 + i * .38))) ** 5;
      if (a < .03) return;
      draw(x - 2, y, 5, 1, 0xfff9d3, .75 * a);
      draw(x, y - 2, 1, 5, 0xffffff, a);
    });
  };
}

export const bubbles: Draw = (bar, draw) => {
  for (let i = 0; i < 7; i++) {
    const t = (bar / 1.5 + i / 7) % 1;
    const x = 96 + (i * 11) % 26 + 2 * Math.sin(turn * t);
    draw(x, 191 - t * 52, 1 + i % 2, 2, 0xfffede, .88 * Math.sin(Math.PI * t));
  }
};

export const steam: Draw = (bar, draw) => {
  for (const x of [67, 85]) {
    for (let i = 0; i < 18; i++) {
      const t = (bar / 2 + i / 18) % 1;
      draw(x + 3 * Math.cos(t * 9 + x + bar * Math.PI), 145 - t * 37, 2, 2, 0xffe7cc, .48 * Math.sin(Math.PI * t));
    }
  }
};
