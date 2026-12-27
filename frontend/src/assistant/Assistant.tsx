import { useChat } from "@ai-sdk/react";
import { ArrowUp, Ear, Hand, Music2, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import BrandMark from "../brand/BrandMark";
import "./Assistant.css";

const prompts = [
  { icon: Hand, text: "拍手总是抢拍怎么办？" },
  { icon: Music2, text: "切分音怎么数？" },
  { icon: Ear, text: "怎么练节奏听写？" },
];

export default function Assistant({ active }: { active: boolean }) {
  const { messages, sendMessage, status, stop, error } = useChat();
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;

  useEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [active, messages, status]);

  if (!active) return null;

  function send() {
    const text = draft.trim();
    if (!text || busy) return;
    follow.current = true;
    void sendMessage({ text });
    setDraft("");
    input.current?.focus();
  }

  return <section className="design-system assistant" aria-label="节奏助手">
    <title>节奏助手 · 节奏训练</title>
    {empty ? <header className="assistant-welcome">
      <BrandMark />
      <h1>今天想练什么节奏？</h1>
    </header> : <>
      <h1>节奏助手</h1>
      <div className="assistant-log" role="log" aria-label="对话" ref={log}
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}>
        {messages.map(message => {
          const text = message.parts.map(part => part.type === "text" ? part.text : "").join("");
          return text && <p key={message.id} data-role={message.role} aria-label={message.role === "user" ? "你" : "节奏助手"}>{text}</p>;
        })}
        {status === "submitted" && <p role="status">正在回复…</p>}
        {error && <p role="alert">{error.message.includes("DEEPSEEK_API_KEY")
          ? "请在后端配置 DEEPSEEK_API_KEY 后重启服务。"
          : "助手暂时无法回复，请稍后再试。"}</p>}
      </div>
    </>}
    <form className="assistant-composer" onSubmit={event => { event.preventDefault(); send(); }}>
      <textarea ref={input} aria-label="消息" rows={2} placeholder="问一个节奏问题…"
        value={draft} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            send();
          }
        }} />
      <div>
        <span>临时对话，刷新后清空</span>
        {busy
          ? <button type="button" aria-label="停止生成" onClick={() => void stop()}><Square size={16} fill="currentColor" /></button>
          : <button type="submit" aria-label="发送" disabled={!draft.trim()}><ArrowUp size={22} /></button>}
      </div>
    </form>
    {empty && <div className="assistant-prompts">
      {prompts.map(({ icon: Icon, text }) =>
        <button key={text} type="button" onClick={() => { setDraft(text); input.current?.focus(); }}>
          <Icon size={17} aria-hidden="true" />{text}
        </button>)}
    </div>}
  </section>;
}
