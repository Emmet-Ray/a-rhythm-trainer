import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import type { SongPerson } from "../core/SongCredits";
import { matchesName } from "./songCatalog";

export function AuthorFilter({ value, options, onChange }: {
  value: string;
  options: readonly (SongPerson & { count: number })[];
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const label = options.find(option => option.id === value)?.name ?? "全部作者";
  return <Popover.Root open={open} onOpenChange={next => { setOpen(next); setSearch(""); }}>
    <Popover.Trigger className="record-filter-trigger orbit-catalog-filter" aria-label="歌曲作者" aria-describedby="song-author-selection" title={label}>
      <span id="song-author-selection">{label}</span><ChevronDown size={16} aria-hidden="true" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="design-system record-filter-menu orbit-catalog-menu orbit-author-menu"
        align="end" sideOffset={6} collisionPadding={12} aria-label="选择作者">
        <Command label="搜索作者" loop shouldFilter={false}>
          <Command.Input placeholder="搜索作者" value={search} onValueChange={setSearch} />
          <Command.List aria-label="歌曲作者">
            <Command.Empty>没有匹配的作者</Command.Empty>
            {options.filter(option => matchesName(option, search)).map(option =>
              <Command.Item key={option.id} value={option.id || "*"} className="record-filter-option"
                data-state={option.id === value ? "checked" : undefined}
                onSelect={() => { onChange(option.id); setSearch(""); setOpen(false); }}>
                {option.id === value && <Check className="orbit-catalog-check" size={16} aria-label="已选" />}
                <span>{option.name}</span>
                <span className="orbit-catalog-count" aria-hidden="true">{option.count}</span>
              </Command.Item>)}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
