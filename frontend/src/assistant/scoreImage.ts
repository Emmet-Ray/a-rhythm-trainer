import { convertFileListToFileUIParts, type FileUIPart } from "ai";
import { useState } from "react";

export const scoreImageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MiB = 1024 * 1024;
type ScoreAttachment =
  | { type: "loading"; size: number }
  | { type: "ready"; size: number; file: FileUIPart }
  | { type: "error"; size: 0; message: string };

async function readImage(file: FileUIPart, size: number): Promise<ScoreAttachment> {
  try {
    const image = new Image();
    image.src = file.url;
    await image.decode();
    if (Math.max(image.naturalWidth, image.naturalHeight) > 8192) {
      return { type: "error", size: 0, message: "谱图最长边不能超过 8192 像素，请裁剪后重试。" };
    }
    return { type: "ready", size, file };
  } catch {
    return { type: "error", size: 0, message: "无法读取谱图，请重新选择图片。" };
  }
}

export function useScoreImages() {
  const [attachments, setAttachments] = useState<ScoreAttachment[]>([]);

  async function add(files: FileList) {
    const selected = Array.from(files);
    const size = selected.reduce((sum, file) => sum + file.size, 0);
    const existingSize = attachments.reduce((sum, item) => sum + item.size, 0);
    const pending = { type: "loading", size } as const;
    setAttachments(current => [...current.filter(item => item.type !== "error"), pending]);

    let results: ScoreAttachment[];
    if (selected.some(file => !scoreImageTypes.includes(file.type))) {
      results = [{ type: "error", size: 0, message: "请选择 PNG、JPEG、WebP 或 GIF 图片。" }];
    } else if (selected.some(file => file.size > 6 * MiB) || existingSize + size > 24 * MiB) {
      results = [{ type: "error", size: 0, message: "单张谱图不能超过 6 MiB，每次合计不能超过 24 MiB。" }];
    } else {
      try {
        const parts = await convertFileListToFileUIParts(files);
        results = await Promise.all(parts.map((part, index) => readImage(part, selected[index].size)));
      } catch {
        results = [{ type: "error", size: 0, message: "无法读取谱图，请重新选择图片。" }];
      }
    }
    // 每批占住添加时的位置。换会话或移除后，迟到的结果不会重新出现。
    setAttachments(current => current.flatMap(item => item === pending ? results : [item]));
  }

  const files = attachments.flatMap(item => item.type === "ready" ? [item.file] : []);
  return {
    attachments, files, add,
    remove: (target: ScoreAttachment) => setAttachments(current => current.filter(item => item !== target)),
    clear: () => setAttachments([]),
  };
}
