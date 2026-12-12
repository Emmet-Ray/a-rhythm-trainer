import Phaser from "phaser";
import { OrbitBackdrop, type OrbitVisualTimeline } from "./OrbitBackdrop";
import { OrbitBalls } from "./OrbitBalls";
import type { PixelBallTemplate } from "./PixelBallArt";
import { OrbitRoad } from "./OrbitRoad";
import { createOrbitMapCamera } from "./OrbitMapCamera";
import { pixelArtSpec, pixelMapMetrics } from "./PixelDrawing";
import { orbitPose, type OrbitTrack } from "../core/OrbitTrack";
import type { OrbitTheme } from "./OrbitTheme";
import type { OrbitFrame } from "../runtime/OrbitSession";
import { ORBIT_LANDING_MS } from "../runtime/OrbitEnding";

type Point = { x: number; y: number };
type Frame = OrbitFrame & { motion: boolean };
export type GameVisualAssets = { ballTemplate: PixelBallTemplate };
/** Road and balls share map-local coordinates. Add gridX/Y to get screen coordinates. */
export type MapFrame = Frame & {
  width: number; height: number; grid: number; gridX: number; gridY: number;
  spacing: number; symbols: ReturnType<typeof pixelMapMetrics>; point: (point: Point) => Point; points: Point[];
  pose: ReturnType<typeof orbitPose>; current: number; last: number; failed: boolean; landed: boolean;
};

/** Scene composition: projects the track once and orders background, road and ball rendering.
 * Subsystems own their textures, style and drawing policy; the map owns grid compositing.
 */
export class OrbitMapView {
  static preload(scene: Phaser.Scene, theme: OrbitTheme, timeline?: OrbitVisualTimeline) {
    OrbitBackdrop.preload(scene, theme, timeline);
  }
  private readonly scene: Phaser.Scene;
  private readonly track: OrbitTrack;
  private readonly screenPoints: Point[];
  private readonly camera: ReturnType<typeof createOrbitMapCamera>;
  private readonly backdrop: OrbitBackdrop;
  private readonly road: OrbitRoad;
  private readonly balls: OrbitBalls;
  private readonly drawing: Phaser.GameObjects.Graphics;
  private readonly pastLayer: Phaser.GameObjects.RenderTexture;
  private readonly mapLayer: Phaser.GameObjects.RenderTexture;
  private pixel = false;
  private resting?: { frame: Frame; width: number; height: number; grid: number };
  constructor(scene: Phaser.Scene, track: OrbitTrack, assets: GameVisualAssets, timeline?: OrbitVisualTimeline) {
    this.scene = scene;
    this.track = track;
    this.screenPoints = track.map.points.map(() => ({ x: 0, y: 0 }));
    this.camera = createOrbitMapCamera(track);
    this.backdrop = new OrbitBackdrop(scene, timeline);
    this.drawing = scene.add.graphics();
    this.pastLayer = scene.add.renderTexture(0, 0, 1, 1).setOrigin(0).setVisible(false);
    this.pastLayer.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.mapLayer = scene.add.renderTexture(0, 0, 1, 1).setOrigin(0).setVisible(false);
    this.mapLayer.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.road = new OrbitRoad(scene, this.drawing, track);
    this.balls = new OrbitBalls(scene, this.drawing, track, assets.ballTemplate);
  }
  refreshTheme(theme: OrbitTheme) {
    this.resting = undefined;
    this.pixel = theme.material === "pixel";
    this.backdrop.refreshTheme(theme);
    this.road.refreshTheme(theme);
    this.balls.refreshTheme(theme);
  }
  private compositeMap(grid: number, gridX: number, gridY: number, width: number, height: number, layer = this.mapLayer) {
    this.drawing.setVisible(!this.pixel).setScale(this.pixel ? 1 / grid : 1);
    layer.setVisible(this.pixel);
    if (!this.pixel) return;
    // One spare cell covers the moving origin without resizing textures during a pan.
    const columns = Math.ceil(width / grid) + 1, rows = Math.ceil(height / grid) + 1;
    if (layer.width !== columns || layer.height !== rows) layer.resize(columns, rows);
    layer.setPosition(Math.round(gridX), Math.round(gridY)).setScale(grid);
    layer.clear().draw(this.drawing).render();
  }

  draw(frame: Frame) {
    const { width, height } = this.scene.scale;
    if (width <= 0 || height <= 0) return;
    // Motion stops on the last hit. Scenery follows the held notes through their release.
    const ending = frame.snapshot.phase === "finishing" || frame.snapshot.phase === "completed";
    const sceneTime = ending ? frame.visualTimeMs : frame.timeMs;
    const sourceGrid = this.backdrop.draw(this.track, sceneTime / frame.beatMs, frame.motion, width, height);
    // Low-resolution scenery should not enlarge the road pixels beyond the reference art.
    // Integer scaling keeps nearest-neighbor texels the same width through the whole pan.
    const reference = pixelArtSpec.background;
    const referenceGrid = Math.max(width / reference.width, height / reference.height);
    const grid = Math.max(1, Math.round(Math.min(sourceGrid, referenceGrid)));
    // 背景和音频时钟照常更新。末拍、失败及命中特效消退后才复用前景纹理。
    const phase = frame.snapshot.phase;
    const settled = phase === "ready" || ((phase === "failed" || phase === "completed")
      && frame.visualTimeMs - Math.max(frame.terminalAt, frame.hit.at) >= ORBIT_LANDING_MS);
    const previous = this.resting;
    if (settled && previous && previous.width === width && previous.height === height && previous.grid === grid
      && previous.frame.snapshot === frame.snapshot && previous.frame.motion === frame.motion
      && previous.frame.timeMs === frame.timeMs && previous.frame.beatMs === frame.beatMs) return;
    this.resting = settled ? { frame, width, height, grid } : undefined;
    const camera = this.camera(frame.timeMs, frame.beatMs, width, height), spacing = camera.spacing;
    // Keep the track origin on a texel center. Pan both road layers by the same
    // remainder so edges, shadows and glyphs never resample independently.
    const origin = (value: number) => this.pixel ? (Math.ceil(value / grid - .5) + .5) * grid : value;
    const x = origin(camera.x), y = origin(camera.y);
    const gridX = camera.x - x, gridY = camera.y - y;
    const point = (p: Point) => ({ x: x + p.x * spacing, y: y + p.y * spacing });
    // 只复用屏幕坐标，避免对选段共享的原始地图做累积平移或取整。
    for (let index = 0; index < this.screenPoints.length; index++) {
      const source = this.track.map.points[index], projectedPoint = this.screenPoints[index];
      projectedPoint.x = x + source.x * spacing;
      projectedPoint.y = y + source.y * spacing;
    }
    const pose = orbitPose(frame.timeMs, frame.beatMs, this.track, frame.snapshot.hits);
    const projected: MapFrame = {
      ...frame, width, height, grid, gridX, gridY, spacing, point, pose,
      symbols: pixelMapMetrics(width, grid),
      points: this.screenPoints,
      current: this.track.anchorOffset + pose.anchor,
      last: this.track.anchorOffset + this.track.targets.length,
      failed: frame.snapshot.phase === "failing" || frame.snapshot.phase === "failed",
      landed: pose.anchor === this.track.targets.length,
    };
    this.drawing.clear();
    this.pastLayer.setVisible(false);
    this.road.draw(projected, this.balls.landingHighlight(projected), alpha => {
      this.pastLayer.setAlpha(alpha);
      this.compositeMap(grid, gridX, gridY, width, height, this.pastLayer);
    });
    this.balls.draw(projected);
    this.compositeMap(grid, gridX, gridY, width, height);
  }
}
