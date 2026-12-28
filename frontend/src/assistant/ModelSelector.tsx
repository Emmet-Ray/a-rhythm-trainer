import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { ArrowUpRight, Check, ChevronDown, RefreshCw, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { AsyncStatus } from "../ui/AsyncStatus";
import { modelServices, type AssistantModel } from "../api/assistantModels";

const compactTokens = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format;

type Props = {
  models: AssistantModel[];
  selected?: AssistantModel;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  requiresImages: boolean;
  onSelect: (id: string) => void;
};

export default function ModelSelector({ models, selected, loading, failed, onRetry, requiresImages, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  if (!models.length) {
    if (loading) return <AsyncStatus pending className="assistant-model-skeleton" label="正在加载模型列表" />;
    if (failed) return <button type="button" className="assistant-model-trigger" onClick={onRetry}
      aria-label="模型加载失败，点击重试" title="重新加载模型列表">
      <span>加载失败</span><RefreshCw size={14} aria-hidden="true" />
    </button>;
    return <Link className="assistant-model-trigger" to="/settings?category=assistant">
      <span>配置模型</span><ArrowUpRight size={15} aria-hidden="true" />
    </Link>;
  }

  return <Popover.Root open={open} onOpenChange={value => { setOpen(value); setKeyboard(false); }}>
    <Popover.Trigger className="assistant-model-trigger" title="选择模型"
      aria-label={selected ? `对话模型，${selected.name}` : "对话模型，选择模型"}>
      <span>{selected?.name ?? "选择模型"}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="design-system assistant-model-dialog" aria-label="选择模型"
        side="top" align="end" sideOffset={12} collisionPadding={12}
        onOpenAutoFocus={event => { event.preventDefault(); search.current?.focus(); }}
        data-keyboard-navigation={keyboard} onPointerMove={() => setKeyboard(false)}
        onKeyDownCapture={event => {
          if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || event.ctrlKey) setKeyboard(true);
        }}>
        <div className="assistant-model-dialog-heading">
          <h2>选择模型</h2>
          <Popover.Close aria-label="关闭模型选择"><X size={18} /></Popover.Close>
        </div>
        {!selected && <p className="model-note">
          上次使用的模型不可用，请重新选择。 <Link to="/settings?category=assistant">前往设置</Link>
        </p>}
        <Command label="搜索模型" loop>
          <Command.Input ref={search} placeholder="搜索模型" onValueChange={() => setKeyboard(true)} />
          <Command.List aria-label="可用模型">
            <Command.Empty>没有匹配的模型</Command.Empty>
            {modelServices.map(service => {
              const items = models.filter(item => item.id.startsWith(service.id + ":"));
              return items.length > 0 && <Command.Group key={service.id} heading={service.name}>
                {items.map(item => <Command.Item key={item.id} value={item.id} keywords={[item.name, service.name]}
                  disabled={requiresImages && !item.supportsImages}
                  onSelect={() => { onSelect(item.id); setOpen(false); }}>
                  <span>{item.name}{requiresImages && !item.supportsImages && <small>不支持图片</small>}</span>
                  <span className="model-capacity">
                    {item.contextWindow && <span title={`上下文窗口 ${item.contextWindow.toLocaleString("zh-CN")} tokens`}>
                      {compactTokens(item.contextWindow)}
                    </span>}
                    {selected?.id === item.id && <Check size={16} aria-label="当前模型" />}
                  </span>
                </Command.Item>)}
              </Command.Group>;
            })}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
