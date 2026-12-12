import type Phaser from "phaser";

type BallPalette = Record<"S" | "B" | "L" | "H" | "C", number>;
export type PixelBallTemplate = {
  rows: readonly string[];
  outline: number;
  primary: BallPalette;
  warm: BallPalette;
};

type BallArt = {
  palette?: BallPalette;
  /** Only the interior, top to bottom. The shared mask owns coverage and outline. */
  pattern?: readonly string[];
  outline?: number;
  guide?: number;
};

export type BallAppearance = { outline?: number; primary?: BallArt; warm?: BallArt };
export const ballDecorations = ["wet-glint", "duet", "ripple", "stardust", "signal", "pulse"] as const;
export type BallDecoration = typeof ballDecorations[number];

function checkColor(color: number, name: string) {
  if (!Number.isInteger(color) || color < 0 || color > 0xffffff) throw Error(`${name} must be a 24-bit RGB color`);
}

/** Resolve once when loading a theme. Content validation uses the same mask as the renderer. */
export function resolveBallPair(template: PixelBallTemplate, appearance?: BallAppearance) {
  function sprite(side: "primary" | "warm") {
    const art = appearance?.[side];
    const palette = art?.palette ?? template[side];
    const outline = art?.outline ?? appearance?.outline ?? template.outline;
    checkColor(outline, side + ".outline");
    for (const key of ["S", "B", "L", "H", "C"] as const) checkColor(palette[key], side + ".palette." + key);
    const guide = art && (art.guide ?? palette.L);
    if (guide !== undefined) checkColor(guide, side + ".guide");
    const pattern = art?.pattern;
    if (!pattern) return { rows: template.rows, outline, palette, guide };
    let line = 0;
    const rows = template.rows.map(row => row.replace(/[SBLHC]+/g, interior => {
      const pixels = pattern[line++];
      if (typeof pixels !== "string" || pixels.length !== interior.length || /[^SBLHC]/.test(pixels)) {
        throw Error(`${side}.pattern row ${line} needs ${interior.length} pixels from SBLHC`);
      }
      return pixels;
    }));
    if (line !== pattern.length) throw Error(`${side}.pattern needs ${line} rows`);
    return { rows, outline, palette, guide };
  }
  const primary = sprite("primary"), warm = sprite("warm");
  if (primary.palette.B === warm.palette.B) throw Error("Dual balls must have distinct body colors");
  return { primary, warm };
}
export type BallPair = ReturnType<typeof resolveBallPair>;
type BallSprite = BallPair["primary"];

/** Transparent padding keeps the existing sprite center and display diameter. */
export function paintPixelBall(ctx: CanvasRenderingContext2D, { rows, outline, palette }: BallSprite) {
  const size = rows.length;
  const colors: Record<string, number> = { ...palette, O: outline };
  ctx.clearRect(0, 0, size * 3, size * 3);
  rows.forEach((row, y) => [...row].forEach((role, x) => {
    if (role === ".") return;
    ctx.fillStyle = `#${colors[role].toString(16).padStart(6, "0")}`;
    ctx.fillRect(size + x, size + y, 1, 1);
  }));
}

/** Scene-local textures. Guide and hit effects do not change the bitmap. */
export function createPixelBallTextures(scene: Phaser.Scene) {
  const textures = new Map<string, Phaser.Textures.CanvasTexture>();
  return (sprite: BallSprite) => {
    const { rows, outline, palette: { S, B, L, H, C } } = sprite;
    const key = JSON.stringify([rows, outline, S, B, L, H, C]);
    let texture = textures.get(key);
    if (!texture) {
      const size = rows.length * 3;
      texture = scene.textures.createCanvas("orbit-gem-" + textures.size, size, size)!;
      paintPixelBall(texture.context, sprite);
      texture.setSmoothPixelArt(true);
      texture.refresh();
      textures.set(key, texture);
    }
    return texture;
  };
}
