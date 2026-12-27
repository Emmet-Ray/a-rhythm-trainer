import { useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronDown, X } from "lucide-react";
import type { ModelSelection } from "../api/modelConnections";
import type { useModelCatalog } from "./useModelCatalog";

type Props = {
  catalog: ReturnType<typeof useModelCatalog>;
  disabled: boolean;
  requiresImages?: boolean;
  onSelect: (selection: ModelSelection) => Promise<boolean>;
};

/** 只展示当前目录。刷新入口在设置页各服务的管理弹窗中。 */
export function ModelSelector({ catalog, disabled, requiresImages = false, onSelect }: Props) {
  const { data, selected, model, available } = catalog;
  const configured = Object.entries(data ?? {}).filter(([, service]) => service.configured);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [keyboardNavigation, setKeyboardNavigation] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement>();
  function close() { setOpen(false); setSearch(""); setKeyboardNavigation(false); }
  async function choose(provider: string, model: string) {
    if (disabled) return;
    if (await onSelect({ provider, model })) close();
  }
  return <div className="assistant-model-control">
    <Popover.Root open={open} onOpenChange={value => { setOpen(value); setSearch(""); setKeyboardNavigation(false); if (value) { setPortalContainer(trigger.current?.closest("dialog") ?? undefined); } }}>
    <Popover.Trigger asChild>
    <button ref={trigger} type="button" className="assistant-model-trigger" aria-haspopup="dialog" aria-expanded={open} disabled={disabled}
      title={selected && !available ? "请重新连接服务或选择其他模型" : "选择模型"}>
      <span>{!data ? "读取模型…" : selected ? `${model?.name ?? selected.model}${available ? "" : " · 不可用"}` : "选择模型"}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    </Popover.Trigger>
    <Popover.Portal container={portalContainer}>
    <Popover.Content className="design-system assistant-model-dialog" aria-label="选择模型" side="top" align="end" sideOffset={12} collisionPadding={12}
      data-keyboard-navigation={keyboardNavigation}
      onPointerMove={() => setKeyboardNavigation(false)}
      onKeyDownCapture={event => { if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || (event.ctrlKey && ["n", "p", "j", "k"].includes(event.key))) setKeyboardNavigation(true); }}
      onOpenAutoFocus={event => { event.preventDefault(); searchInput.current?.focus(); }}
      onEscapeKeyDown={event => { event.preventDefault(); event.stopPropagation(); close(); }}>
      <div className="assistant-model-dialog-content">
        <div className="assistant-model-dialog-heading"><h2>选择模型</h2><button type="button" aria-label="关闭模型选择" onClick={close}><X size={18} /></button></div>
        <Command label="模型" loop>
          <Command.Input ref={searchInput} placeholder="搜索模型" value={search} onValueChange={value => { setSearch(value); setKeyboardNavigation(false); }} />
          <Command.List aria-label="可用模型">
            <Command.Empty>没有匹配的模型</Command.Empty>
            {configured.map(([id, service]) => <Command.Group key={id} heading={service.name}>
              {service.models.map(item => <Command.Item key={item.id} value={`${id}/${item.id}`} keywords={[item.name, service.name]}
                disabled={disabled || service.needs_authorization || (requiresImages && item.supports_images === false)} onSelect={() => { void choose(id, item.id); }}>
                <span>{item.name}{requiresImages && item.supports_images === false && <small className="assistant-model-unavailable">不支持图片</small>}</span>{selected?.provider === id && selected.model === item.id && <Check size={16} aria-label="当前模型" />}
              </Command.Item>)}
            </Command.Group>)}
          </Command.List>
        </Command>
        {!configured.some(([, service]) => service.models.length && !service.needs_authorization) && <p>请在设置 → 模型服务中更新连接或刷新模型列表</p>}
      </div>
    </Popover.Content>
    </Popover.Portal>
    </Popover.Root>
  </div>;
}
