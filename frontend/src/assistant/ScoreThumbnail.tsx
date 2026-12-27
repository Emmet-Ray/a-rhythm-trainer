import type { FileUIPart } from "ai";
import { useState } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";

export default function ScoreThumbnail({ file, images, alt }: {
  file: FileUIPart;
  images: FileUIPart[];
  alt: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="score-thumbnail" aria-label={`查看${alt}`} aria-haspopup="dialog"
      onClick={() => setOpen(true)}>
      <img src={file.url} alt={alt} />
    </button>
    {open && <Lightbox open close={() => setOpen(false)} plugins={[Zoom]}
      index={images.indexOf(file)} slides={images.map(({ url }, i) => ({ src: url, alt: `谱图 ${i + 1}` }))}
      carousel={{ finite: true }} controller={{ closeOnBackdropClick: true }}
      zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
      labels={{
        Lightbox: "谱图预览", Close: "关闭预览", "Zoom in": "放大", "Zoom out": "缩小",
        Previous: "上一张", Next: "下一张", Carousel: "谱图", Slide: "图片", "{index} of {total}": "第 {index} 张，共 {total} 张",
      }} />}
  </>;
}
