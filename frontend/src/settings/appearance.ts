export const themes = [
  { id: "purple", label: "紫色" },
  { id: "blue", label: "蓝色" },
  { id: "teal", label: "青绿色" },
] as const;
export type Theme = typeof themes[number]["id"];
export const DEFAULT_THEME: Theme = "purple";
const STORAGE_KEY = "rhythm-trainer.appearance";
const MODE_STORAGE_KEY = "rhythm-trainer.color-mode";
export const colorModes = [
  { id: "system", label: "跟随系统" },
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
] as const;
export type ColorMode = typeof colorModes[number]["id"];
export const DEFAULT_COLOR_MODE: ColorMode = "system";

const BALL_MODE_KEY = "rhythm-trainer.ball-mode";
export const ballModes = [
  { id: "level", label: "跟随关卡" },
  { id: "classic", label: "经典" },
  { id: "contrast", label: "高对比度" },
] as const;
export type BallMode = typeof ballModes[number]["id"];
function parseBallMode(value: unknown): BallMode {
  return ballModes.find(mode => mode.id === value)?.id ?? "level";
}

type Appearance = Readonly<{ theme: Theme; colorMode: ColorMode; ballMode: BallMode; storageAvailable: boolean }>;
let current: Appearance = { theme: DEFAULT_THEME, colorMode: DEFAULT_COLOR_MODE, ballMode: "level", storageAvailable: true };
let systemPreference: MediaQueryList | undefined;

function parseTheme(value: unknown): Theme {
  return themes.find(theme => theme.id === value)?.id ?? DEFAULT_THEME;
}

function applyColorMode() {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.colorMode = current.colorMode === "system"
      ? (systemPreference?.matches ? "dark" : "light") : current.colorMode;
  }
}

function apply(theme: Theme, colorMode: ColorMode, storageAvailable: boolean, ballMode = current.ballMode): Appearance {
  current = { theme, colorMode, ballMode, storageAvailable };
  if (typeof document !== "undefined") document.documentElement.dataset.theme = theme;
  applyColorMode();
  return current;
}

/** 启动时、React 渲染前调用；损坏或未知偏好回退默认，不修改其他本地数据。 */
export function initializeAppearance(): Appearance {
  systemPreference?.removeEventListener("change", applyColorMode);
  systemPreference = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)") : undefined;
  systemPreference?.addEventListener("change", applyColorMode);
  try {
    const theme = parseTheme(globalThis.localStorage.getItem(STORAGE_KEY));
    const storedMode = globalThis.localStorage.getItem(MODE_STORAGE_KEY);
    const mode = colorModes.find(mode => mode.id === storedMode)?.id ?? DEFAULT_COLOR_MODE;
    return apply(theme, mode, true, parseBallMode(globalThis.localStorage.getItem(BALL_MODE_KEY)));
  } catch {
    return apply(DEFAULT_THEME, DEFAULT_COLOR_MODE, false, "level");
  }
}

/** 读取当前已应用的选择；保存失败后跨页面导航仍保留本次偏好。 */
export function getAppearance(): Appearance {
  return current;
}

/** 立即应用并尽力保存。只修改配色偏好。 */
export function selectTheme(theme: Theme): Appearance {
  const next = parseTheme(theme);
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, next);
    return apply(next, current.colorMode, true);
  } catch {
    return apply(next, current.colorMode, false);
  }
}

/** 明暗偏好独立于配色存储；跟随系统时无需重挂载页面或谱面。 */
export function selectColorMode(mode: ColorMode): Appearance {
  const next = colorModes.find(item => item.id === mode)?.id ?? DEFAULT_COLOR_MODE;
  try {
    globalThis.localStorage.setItem(MODE_STORAGE_KEY, next);
    return apply(current.theme, next, true);
  } catch {
    return apply(current.theme, next, false);
  }
}

export function selectBallMode(mode: BallMode): Appearance {
  const next = parseBallMode(mode);
  try {
    globalThis.localStorage.setItem(BALL_MODE_KEY, next);
    current = { ...current, ballMode: next, storageAvailable: true };
  } catch {
    current = { ...current, ballMode: next, storageAvailable: false };
  }
  return current;
}

export function resetAppearance(): Appearance {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, DEFAULT_THEME);
    globalThis.localStorage.setItem(MODE_STORAGE_KEY, DEFAULT_COLOR_MODE);
    globalThis.localStorage.setItem(BALL_MODE_KEY, "level");
    return apply(DEFAULT_THEME, DEFAULT_COLOR_MODE, true, "level");
  } catch {
    return apply(DEFAULT_THEME, DEFAULT_COLOR_MODE, false, "level");
  }
}

if (import.meta.hot) import.meta.hot.dispose(() => systemPreference?.removeEventListener("change", applyColorMode));
