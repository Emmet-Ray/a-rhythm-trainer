import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import type { AssistantModel } from "../api/assistantModels";
import type { Message } from "./conversations";

const formatTokens = new Intl.NumberFormat("zh-CN").format;
const formatPercent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 }).format;

export default function ContextWindow({ model, lastReply }: { model: AssistantModel; lastReply?: Message }) {
  const [open, setOpen] = useState<"hover" | "pinned" | null>(null);
  const capacity = model.contextWindow;
  const used = lastReply ? lastReply.metadata?.contextTokens : 0;
  const estimated = !!lastReply && used != null && lastReply.metadata?.model !== model.id;
  const ratio = capacity && used != null ? used / capacity : null;
  const percent = ratio == null ? null : ratio > 0 && ratio < 0.001 ? "<0.1%" : formatPercent(ratio);
  const tone = ratio == null ? "unknown" : ratio >= 0.9 ? "high" : ratio >= 0.7 ? "warning" : "normal";
  const label = percent ? `上下文窗口，${estimated ? "估算" : ""}已使用 ${percent}` : "上下文窗口，占用比例未知";

  return <div className="context-window" data-tone={tone}
    onPointerLeave={() => { if (open === "hover") setOpen(null); }}>
    <Popover.Root open={!!open} onOpenChange={next => setOpen(next ? "pinned" : null)}>
      <Popover.Trigger type="button" className="context-trigger" aria-label={label}
        onPointerEnter={event => { if (event.pointerType === "mouse" && !open) setOpen("hover"); }}
        onClick={event => {
          if (open === "hover") {
            event.preventDefault();
            setOpen("pinned");
          }
        }}>
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" strokeWidth="2.5" aria-hidden="true">
          <circle cx="10" cy="10" r="8" stroke="var(--ds-muted)" strokeOpacity=".4" strokeDasharray={ratio == null ? "3 2" : undefined} />
          {ratio != null && ratio > 0 && <circle cx="10" cy="10" r="8" stroke="currentColor" transform="rotate(-90 10 10)"
            strokeLinecap="round" pathLength="1" strokeDasharray={`${Math.min(ratio, 1)} 1`} />}
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="design-system token-details context-details" data-tone={tone}
          side="top" aria-label="上下文窗口" collisionPadding={12}
          onOpenAutoFocus={event => event.preventDefault()}
          onCloseAutoFocus={event => event.preventDefault()}>
          <strong>上下文窗口 {percent && <span>{percent}</span>}</strong>
          {ratio != null && <div className="context-track"><div style={{ width: Math.min(100, ratio * 100) + "%" }} /></div>}
          <dl>
            <div><dt>已使用</dt><dd>{used == null ? "未知" : formatTokens(used)}</dd></div>
            {capacity != null && used != null &&
              <div><dt>{used > capacity ? "已超出" : "剩余"}</dt><dd>{formatTokens(Math.abs(capacity - used))}</dd></div>}
            <div><dt>总容量</dt><dd>{capacity ? formatTokens(capacity) + " tokens" : "未知"}</dd></div>
          </dl>
          {estimated && <p>按上一模型的用量估算</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
