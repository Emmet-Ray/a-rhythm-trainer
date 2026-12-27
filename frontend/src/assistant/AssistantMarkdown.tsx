import { memo } from "react";
import Markdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import remend from "remend";
import "./AssistantMarkdown.css";

const components: Components = {
  h1: ({ children }) => <h2>{children}</h2>,
  a: ({ href, children }) => href && /^https?:\/\//i.test(href)
    ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    : <span>{children}</span>,
  img: ({ alt }) => alt || null,
  table: ({ children }) => <div className="markdown-table"><table>{children}</table></div>,
};

// 单个波浪号常用于速度范围，例如 60~80 BPM。
const plugins: Options["remarkPlugins"] = [[remarkGfm, { singleTilde: false }]];

export default memo(function AssistantMarkdown({ text, streaming }: { text: string; streaming: boolean }) {
  // 只补全显示中的片段，保留原文用于复制和历史恢复。
  const content = streaming ? remend(text, { linkMode: "text-only", pendingInlineMarkers: true }) : text;
  return <div className="assistant-markdown">
    <Markdown skipHtml remarkPlugins={plugins} components={components}>{content}</Markdown>
  </div>;
});
