import type Phaser from "phaser";
import type { OrbitTrack } from "../core/OrbitTrack";
import type { MapFrame } from "./OrbitMapView";
import { orbitMapStyle, themeHex as hex, mixThemeColor as mix, type OrbitTheme } from "./OrbitTheme";
import { pixelArtSpec, pixelGlyphs, drawPixelGlyph, drawPixelRing } from "./PixelDrawing";
import { ORBIT_LANDING_MS, ORBIT_FAILURE_REVEAL_MS } from "../runtime/OrbitEnding";
import { createPixelBallTextures, resolveBallPair, type BallDecoration, type BallPair, type PixelBallTemplate } from "./PixelBallArt";

type Point = { x: number; y: number };

export const gemBallSpec = {
  pixels: pixelArtSpec.ballPixels,
  ringScale: [1, 1.3, 1.6, 1.9], ringAlpha: [.9, .7, .45, .2],
  trailAlpha: [.6, .45, .3, .15],
} as const;
/** 优先使用地图同格；只在相对原球径偏差不超过10%时采用，否则保留原直径。 */
export function gemBallSize(grid: number, originalDiameter: number) {
  const nativeDiameter = gemBallSpec.pixels * grid;
  const aligned = Math.abs(nativeDiameter / originalDiameter - 1) <= .1;
  return { diameter: aligned ? nativeDiameter : originalDiameter, aligned };
}
/** 使用未包裹的轨道角度；晚按越过目标时返回0，不能绕整圈重新点亮。 */
export function gemGuideSweep(angle: number, targetAngle: number, direction: 1 | -1) {
  return Math.max(0, Math.min(Math.PI * 2, (targetAngle - angle) * direction));
}
/** 四点、两格间隔优先；160ms仅为可见历史上限，段首及慢速时允许少画。 */
export function gemTrailOffsets(grid: number, spacing: number, radiansPerMs: number, elapsedMs: number, radius = 0) {
  const available = radiansPerMs * Math.min(Math.max(0, elapsedMs), 160);
  // Decorated trails start outside the sprite, without inventing pre-hit history.
  const start = Math.max(2 * grid, radius + grid / 2);
  return [0, 1, 2, 3].map(k => (start + 2 * k * grid) / spacing).filter(angle => angle <= available + 1e-10);
}
export function gemHitFrame(age: number) {
  return age >= 0 && age < 240 ? Math.floor(age / 60) : null;
}

export type GemBallFrame = {
  anchor: Point; spacing: number; grid: number; diameter: number;
  angle: number; targetAngle: number | null; direction: 1 | -1; movingWarm: boolean;
  elapsedMs: number; radiansPerMs: number; motion: boolean; moving: boolean;
  hit: { point: Point; age: number; warm: boolean } | null;
};

/** 宝石双球共用的圆周、拖尾和命中表现。只读取本帧状态，不拥有计时器或判定。 */
export class GemBallEffects {
  private readonly pair: BallPair;
  constructor(pair: BallPair) { this.pair = pair; }
  private tones(warm: boolean) {
    const { S, B, L, H } = warm ? this.pair.warm.palette : this.pair.primary.palette;
    return [S, B, L, H];
  }
  landingHighlight(age: number, warm: boolean) {
    return age >= 0 && age < 120 ? (warm ? this.pair.warm.palette : this.pair.primary.palette).H : undefined;
  }

  /** Reconstruct the last few successful arcs in score time. Never draw a
   * straight connector between alternating balls or across a practice cut. */
  drawDuet(g: Phaser.GameObjects.Graphics, frame: MapFrame, track: OrbitTrack, diameter: number) {
    const { hit, beatMs, visualTimeMs, grid, spacing, points, last, landed } = frame;
    if (!frame.motion || frame.failed || !hit.index) return;
    const tile = track.anchorOffset + hit.index;
    const age = visualTimeMs - hit.at, end = points[tile];
    const palette = tile % 2 ? this.pair.warm.palette : this.pair.primary.palette;
    const beat = track.targets[hit.index - 1];
    const pixel = (x: number, y: number) =>
      g.fillRect(Math.round(x / grid) * grid, Math.round(y / grid) * grid, grid, grid);

    if (age >= 0 && age < 120) {
      g.fillStyle(palette.H, .42 * (1 - age / 120));
      g.fillCircle(end.x, end.y, spacing * pixelArtSpec.roadWidthRatio / 2);
    }
    if (age >= 0 && age < 200 && frame.snapshot.feedback === "准确") {
      const t = age / 200;
      g.fillStyle(palette.L, .94 * (1 - t));
      for (const x of [-1, 0, 1]) {
        pixel(end.x + x * diameter * (.44 + .42 * t),
          end.y - diameter * (.38 + (1.25 - Math.abs(x) * .45) * t - .4 * t * t));
      }
    }
    // A held landing or rest gives a phrase room to breathe.
    const gap = (track.targets[hit.index] ?? track.durationBeats) - beat;
    if (gap >= 1 && age >= 0 && age < 460) {
      const t = age / 460;
      drawPixelRing(g, end.x, end.y, diameter * (.62 + .84 * t), grid, palette.H, .46 * (1 - t));
    }
    if (landed && last === points.length - 1) {
      const t = (visualTimeMs - Math.max(hit.at, beat * beatMs)) / Math.max(600, gap * beatMs);
      if (t >= 0 && t < 1) {
        for (const index of [last - 1, last]) {
          const color = index % 2 ? this.pair.warm.palette : this.pair.primary.palette;
          const { x, y } = points[index];
          for (let i = 1; i <= 6; i++) {
            g.fillStyle(color.L, .078 * (1 - t));
            g.fillCircle(x, y, spacing * (.22 + i * .082 + .14 * Math.sin(t * Math.PI)));
          }
        }
      }
    }
    for (let i = frame.pose.anchor - 1; i > 0; i--) {
      const ago = visualTimeMs - track.targets[i] * beatMs;
      const duration = (track.targets[i] - track.targets[i - 1]) * beatMs;
      if (ago >= 360 || duration > 245) break;
      const from = points[track.anchorOffset + i];
      const color = (track.anchorOffset + i) % 2 ? this.pair.primary.palette : this.pair.warm.palette;
      const sweep = duration / beatMs * track.radiansPerBeat[i];
      const count = Math.ceil(sweep * spacing / grid);
      for (let j = 0; j < count; j++) {
        const t = j / count, fade = 1 - (ago + t * duration) / 360;
        if (fade <= 0) break;
        const a = track.angles[i] + track.directions[i] * sweep * (1 - t);
        g.fillStyle(color.L, .65 * fade);
        pixel(from.x + spacing * Math.cos(a), from.y + spacing * Math.sin(a));
      }
    }
  }

  draw(g: Phaser.GameObjects.Graphics, frame: GemBallFrame, accent?: BallDecoration) {
    const { anchor, spacing, grid, diameter, angle, targetAngle, direction, movingWarm, hit } = frame;
    const moving = movingWarm ? this.pair.warm : this.pair.primary;
    if (targetAngle !== null) {
      const sweep = gemGuideSweep(angle, targetAngle, direction);
      const count = Math.max(16, Math.round(Math.PI * 2 * spacing / (grid * 3)));
      for (let i = 0; i < count; i++) {
        const a = targetAngle + i / count * Math.PI * 2;
        const ahead = (((a - angle) * direction % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const active = sweep > 0 && ahead <= sweep + 1e-8;
        const x = Math.round((anchor.x + Math.cos(a) * spacing) / grid) * grid;
        const y = Math.round((anchor.y + Math.sin(a) * spacing) / grid) * grid;
        // A dark foot keeps the lit arc visible over skies and bright road edges.
        if (moving.guide !== undefined && active) {
          g.fillStyle(moving.outline, .69);
          g.fillRect(x, y + grid, grid, grid);
        }
        g.fillStyle(moving.guide ?? moving.palette.B, active ? (moving.guide === undefined ? .55 : .84) : .18);
        g.fillRect(x, y, grid, grid);
      }
    }
    if (frame.motion && frame.moving) {
      const movingTones = this.tones(movingWarm);
      const radius = moving.guide === undefined ? 0 : diameter / 2;
      gemTrailOffsets(grid, spacing, frame.radiansPerMs, frame.elapsedMs, radius).forEach((offset, i) => {
        const a = angle - direction * offset;
        const x = Math.round((anchor.x + Math.cos(a) * spacing) / grid) * grid;
        const y = Math.round((anchor.y + Math.sin(a) * spacing) / grid) * grid;
        const alpha = gemBallSpec.trailAlpha[i];
        if (accent === "pulse") {
          g.fillStyle(moving.palette.B, alpha);
          g.fillRect(x - grid, y - grid, 3 * grid, 3 * grid);
        }
        g.fillStyle(accent === "pulse" ? moving.palette.H : movingTones[3 - i], alpha);
        g.fillRect(x, y, grid, grid);
        if (accent === "signal" && i % 2 === 0) g.fillRect(x + grid, y, grid, grid);
        if (accent === "stardust" && i === 2) {
          g.fillStyle(moving.palette.H, alpha * .8);
          g.fillRect(x - grid, y, grid * 3, grid);
          g.fillRect(x, y - grid, grid, grid * 3);
        }
      });
    }
    const index = hit ? gemHitFrame(hit.age) : null;
    if (!frame.motion || !hit || index === null) return;
    const tones = this.tones(hit.warm);
    drawPixelRing(g, hit.point.x, hit.point.y, diameter * gemBallSpec.ringScale[index] / 2, grid,
      tones[Math.max(0, 2 - index)], gemBallSpec.ringAlpha[index]);
    if (accent && index < 3) this.drawAccent(g, accent, hit.point, diameter, grid, index, tones[3]);
  }

  private drawAccent(g: Phaser.GameObjects.Graphics, accent: BallDecoration, point: Point,
    diameter: number, grid: number, index: number, highlight: number) {
    if (accent === "duet") return;
    if (accent !== "wet-glint") {
      const x = Math.round(point.x / grid) * grid, y = Math.round(point.y / grid) * grid;
      const offset = (Math.round(diameter / (2 * grid)) + 1 + index) * grid;
      g.fillStyle(highlight, [.85, .56, .27][index]);
      for (const side of [-1, 1]) {
        if (accent === "ripple") {
          g.fillRect(x + side * offset - grid, y + 2 * grid, 3 * grid, grid);
          g.fillRect(x + side * (offset - grid), y + 4 * grid, 2 * grid, grid);
        } else if (accent === "stardust") {
          const sx = x + side * (offset - grid), sy = y - side * (offset - 2 * grid);
          g.fillRect(sx, sy - grid, grid, 3 * grid);
          g.fillRect(sx - grid, sy, 3 * grid, grid);
        } else if (accent === "signal") {
          g.fillRect(x + side * offset, y - 2 * grid, grid, 5 * grid);
          for (const dy of [-2, 2]) g.fillRect(x + side * (offset - grid), y + dy * grid, grid, grid);
        } else {
          for (let bar = 0; bar < 3; bar++) {
            const h = (bar === 1 ? 2 : 1) * grid;
            g.fillRect(x + side * (offset + bar * 2 * grid), y - h, grid, h * 2 + grid);
          }
        }
      }
    } else {
      const length = [3, 5, 6][index] * grid;
      g.fillStyle(0xe0cda4, [.6, .4, .2][index]);
      const x = Math.round((point.x - length / 2) / grid) * grid;
      const y = Math.round((point.y + diameter / 2) / grid) * grid;
      g.fillRect(x, y, length, grid);
      g.fillRect(x + grid, y + grid * 2, length, grid);
    }
  }
}

/** 圆心与半径使用实际运动几何；将一段实线对准目标，避免落点恰好处于虚线间隙。 */
export function drawOrbitGuide(
  graphics: Phaser.GameObjects.Graphics,
  anchor: { x: number; y: number },
  target: { x: number; y: number },
  radius: number,
  color: number,
) {
  const count = Math.max(16, Math.round(Math.PI * 2 * radius / 12));
  const step = Math.PI * 2 / count, halfDash = step * .22;
  const targetAngle = Math.atan2(target.y - anchor.y, target.x - anchor.x);
  graphics.lineStyle(1, color, .42);
  for (let i = 0; i < count; i++) {
    const angle = targetAngle + i * step;
    graphics.beginPath();
    graphics.arc(anchor.x, anchor.y, radius, angle - halfDash, angle + halfDash);
    graphics.strokePath();
  }
}

/** Owns the two sprites, texture cache, sizing, identity, guides and transient feedback.
 * Effects draw into the shared map canvas so pixel-grid compositing and layer order stay consistent.
 */
export class OrbitBalls {
  private readonly primaryTexture: Phaser.Textures.CanvasTexture;
  private readonly warmTexture: Phaser.Textures.CanvasTexture;
  private readonly primaryBall: Phaser.GameObjects.Image;
  private readonly warmBall: Phaser.GameObjects.Image;
  private readonly pixelBallTextures: ReturnType<typeof createPixelBallTextures>;
  private readonly template: PixelBallTemplate;
  private gemEffects!: GemBallEffects;
  private readonly track: OrbitTrack;
  private readonly drawing: Phaser.GameObjects.Graphics;
  private colors!: ReturnType<typeof orbitMapStyle>["colors"];
  private pixel = false;
  private pixelCell = 3;
  private decoration?: BallDecoration;
  constructor(scene: Phaser.Scene, drawing: Phaser.GameObjects.Graphics, track: OrbitTrack, template: PixelBallTemplate) {
    this.drawing = drawing;
    this.track = track;
    this.template = template;
    this.pixelBallTextures = createPixelBallTextures(scene);
    this.primaryTexture = scene.textures.createCanvas("orbit-map-primary", 96, 96)!;
    this.warmTexture = scene.textures.createCanvas("orbit-map-warm", 96, 96)!;
    this.primaryBall = scene.add.image(0, 0, this.primaryTexture);
    this.warmBall = scene.add.image(0, 0, this.warmTexture);
  }
  refreshTheme(theme: OrbitTheme) {
    const style = orbitMapStyle(theme);
    this.colors = style.colors;
    this.pixel = theme.material === "pixel";
    this.decoration = theme.material === "pixel" ? theme.ballDecoration : undefined;
    if (theme.material === "pixel") {
      const pair = resolveBallPair(this.template, theme.ballAppearance);
      this.gemEffects = new GemBallEffects(pair);
      this.primaryBall.setTexture(this.pixelBallTextures(pair.primary).key);
      this.warmBall.setTexture(this.pixelBallTextures(pair.warm).key);
    } else {
      this.paintBall(this.primaryTexture, this.colors.primary);
      this.paintBall(this.warmTexture, this.colors.warm);
      this.primaryBall.setTexture(this.primaryTexture.key);
      this.warmBall.setTexture(this.warmTexture.key);
    }
  }
  landingHighlight(frame: MapFrame) {
    return this.pixel ? this.gemEffects.landingHighlight(frame.visualTimeMs - frame.hit.at,
      (frame.hit.index + this.track.anchorOffset) % 2 === 1) : undefined;
  }
  private paintBall(texture: Phaser.Textures.CanvasTexture, color: number) {
    texture.setSmoothPixelArt(false);
    const ctx = texture.context, mid = texture.width / 2, radius = texture.width / 6;
    ctx.clearRect(0, 0, texture.width, texture.height);
    // 宽地块配哑光球：只保留柔和的上下明暗和近身阴影，不绘制玻璃高光或大光晕。
    const body = ctx.createLinearGradient(0, mid - radius, 0, mid + radius);
    body.addColorStop(0, hex(mix(color, 0xffffff, .07))); body.addColorStop(.5, hex(color));
    body.addColorStop(1, hex(mix(color, 0, .04)));
    ctx.save(); ctx.shadowColor = "#00000024"; ctx.shadowBlur = radius * .16; ctx.shadowOffsetY = radius * .08;
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(mid, mid, radius, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.strokeStyle = `${hex(mix(color, 0xffffff, .35))}60`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(mid, mid, radius - .5, 0, Math.PI * 2); ctx.stroke();
    texture.refresh();
  }

  private ring(x: number, y: number, radius: number, color: number, alpha = 1, width = 2) {
    if (this.pixel) drawPixelRing(this.drawing, x, y, radius, this.pixelCell, color, alpha);
    else { this.drawing.lineStyle(width, color, alpha); this.drawing.strokeCircle(x, y, radius); }
  }

  draw(frame: MapFrame) {
    const { grid, gridX, gridY, spacing, point, points, pose, last, failed, landed } = frame;
    const c = this.colors, g = this.drawing;
    this.pixelCell = frame.symbols.cell;
    const roadWidth = spacing * (this.pixel ? pixelArtSpec.roadWidthRatio : .48);
    const radius = spacing * (this.pixel ? pixelArtSpec.ballRadiusRatio : .2);
    const displayRadius = this.pixel ? gemBallSize(grid, radius * 2).diameter / 2 : radius;
    const hitAge = frame.visualTimeMs - frame.hit.at;
    const hitWarm = (frame.hit.index + this.track.anchorOffset) % 2 === 1;
    const anchor = point(this.track.points[pose.anchor]);
    const moving = { x: anchor.x + Math.cos(pose.angle) * spacing, y: anchor.y + Math.sin(pose.angle) * spacing };
    if (this.pixel) {
      const start = pose.anchor === 0 ? (this.track.targets[0] ?? 0) - this.track.leadInBeats : this.track.targets[pose.anchor - 1];
      if (this.decoration === "duet") this.gemEffects.drawDuet(g, frame, this.track, displayRadius * 2);
      this.gemEffects.draw(g, {
        anchor, spacing, grid, diameter: displayRadius * 2, angle: pose.angle, direction: pose.direction,
        targetAngle: pose.anchor < this.track.targets.length ? this.track.angles[pose.anchor + 1] - Math.PI : null,
        movingWarm: pose.primaryAnchored, elapsedMs: Math.max(0, frame.timeMs - start * frame.beatMs),
        radiansPerMs: this.track.radiansPerBeat[pose.anchor] / frame.beatMs,
        motion: frame.motion, moving: pose.anchor < this.track.targets.length && ["playing", "count-in", "finishing"].includes(frame.snapshot.phase),
        hit: frame.hit.index > 0 && frame.hit.index <= this.track.targets.length
          ? { point: point(this.track.points[frame.hit.index]), age: hitAge, warm: hitWarm } : null,
      }, this.decoration);
    }
    if (!this.pixel && pose.anchor < this.track.targets.length) {
      const next = point(this.track.points[pose.anchor + 1]);
      drawOrbitGuide(g, anchor, next, spacing, c.mark);
    }
    if (frame.motion) {
      if (!this.pixel && pose.anchor < this.track.targets.length && (frame.snapshot.phase === "playing" || frame.snapshot.phase === "count-in" || frame.snapshot.phase === "finishing")) {
        const start = pose.anchor === 0 ? (this.track.targets[0] ?? 0) - this.track.leadInBeats : this.track.targets[pose.anchor - 1];
        const elapsed = Math.max(0, frame.timeMs / frame.beatMs - start);
        const tail = Math.min(elapsed, 160 / frame.beatMs);
        // 解析当前圆弧，不缓存上一帧位置；交换圆心时不可能连到另一颗球。
        for (let i = 0; i < 20; i++) {
          const from = pose.angle - pose.direction * this.track.radiansPerBeat[pose.anchor] * tail * (1 - i / 20);
          const to = pose.angle - pose.direction * this.track.radiansPerBeat[pose.anchor] * tail * (1 - (i + 1) / 20);
          const color = pose.primaryAnchored ? c.warm : c.primary;
          g.lineStyle(Math.max(1, roadWidth * .055), color, .04 + .3 * i / 20);
          g.beginPath(); g.arc(anchor.x, anchor.y, spacing, from, to, pose.direction === -1); g.strokePath();
        }
      }
      const age = frame.visualTimeMs - frame.hit.at;
      if (!this.pixel && age >= 0 && age < 240 && frame.hit.index < this.track.targets.length) {
        const hit = point(this.track.points[frame.hit.index]);
        this.ring(hit.x, hit.y, roadWidth * .55 + age * .035, c.primary, .55 * (1 - age / 240), 1.5);
      }
      const landing = frame.visualTimeMs - Math.max(frame.hit.at, (this.track.targets.at(-1) ?? 0) * frame.beatMs);
      if (landed && landing >= 0 && landing < ORBIT_LANDING_MS) {
        const amount = landing / ORBIT_LANDING_MS, end = points[last];
        this.ring(end.x, end.y, spacing * (.36 + .28 * (1 - (1 - amount) ** 3)), c.primary, .65 * (1 - amount));
      }
    }
    if (failed) {
      const target = points[this.track.anchorOffset + frame.snapshot.hits + 1], mark = spacing * .085;
      if (this.pixel) drawPixelGlyph(g, pixelGlyphs.close, target.x, target.y, this.pixelCell, c.error);
      else {
        g.lineStyle(Math.max(1.5, spacing * .026), c.error);
        g.lineBetween(target.x - mark, target.y - mark, target.x + mark, target.y + mark);
        g.lineBetween(target.x - mark, target.y + mark, target.x + mark, target.y - mark);
      }
      const age = frame.visualTimeMs - frame.terminalAt;
      if (frame.motion && age >= 0 && age < ORBIT_FAILURE_REVEAL_MS) {
        const amount = age / ORBIT_FAILURE_REVEAL_MS;
        const origin = frame.snapshot.failure === "late" ? target : moving;
        this.ring(origin.x, origin.y, spacing * (.24 + amount * .22), c.error, .8 * (1 - amount));
      }
    }
    const landingAge = frame.visualTimeMs - Math.max(frame.hit.at, (this.track.targets.at(-1) ?? 0) * frame.beatMs);
    const settle = frame.motion && landed && landingAge >= 0 && landingAge < ORBIT_LANDING_MS
      ? 1 + .045 * Math.sin(Math.PI * landingAge / ORBIT_LANDING_MS) : 1;
    const primary = pose.primaryAnchored ? anchor : moving, warm = pose.primaryAnchored ? moving : anchor;
    this.primaryBall.setPosition(primary.x + gridX, primary.y + gridY).setDisplaySize(displayRadius * 6 * settle, displayRadius * 6 * settle).setAlpha(failed ? .82 : 1);
    this.warmBall.setPosition(warm.x + gridX, warm.y + gridY).setDisplaySize(displayRadius * 6 * settle, displayRadius * 6 * settle).setAlpha(failed ? .82 : 1);
  }
}
