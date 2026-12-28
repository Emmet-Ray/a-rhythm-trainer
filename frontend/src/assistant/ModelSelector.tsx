import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronDown, X } from "lucide-react";
import { useRef, useState } from "react";
import { modelServices, type AssistantModel } from "../api/assistantModels";

type Props = {
  models: AssistantModel[];
  selected?: AssistantModel;
  disabled: boolean;
  requiresImages: boolean;
  onSelect: (id: string) => void;
};

export default function ModelSelector({ models, selected, disabled, requiresImages, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  return <Popover.Root open={open} onOpenChange={value => { setOpen(value); setKeyboard(false); }}>
    <Popover.Trigger className="assistant-model-trigger" disabled={disabled} title="选择模型"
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
        <Command label="搜索模型" loop>
          <Command.Input ref={search} placeholder="搜索模型" onValueChange={() => setKeyboard(true)} />
          <Command.List aria-label="可用模型">
            <Command.Empty>没有匹配的模型</Command.Empty>
            {modelServices.map(service => {
              const items = models.filter(item => item.id.startsWith(service.id + ":"));
              return items.length > 0 && <Command.Group key={service.id} heading={service.name}>
                {items.map(item => <Command.Item key={item.id} value={item.id} keywords={[item.name, service.name]}
                  disabled={disabled || (requiresImages && !item.supportsImages)}
                  onSelect={() => { onSelect(item.id); setOpen(false); }}>
                  <span>{item.name}{requiresImages && !item.supportsImages && <small>不支持图片</small>}</span>
                  {selected?.id === item.id && <Check size={16} aria-label="当前模型" />}
                </Command.Item>)}
              </Command.Group>;
            })}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
