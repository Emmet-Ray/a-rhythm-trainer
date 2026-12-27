import { useId, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { useModal } from "./useModal";

/** 条件挂载的居中弹窗：统一焦点、滚动锁和退出动效，业务只提供内容及操作。 */
export function Modal({ title, description, busy = false, closeLabel = "关闭", onClose, children, style, initialFocus }: {
  initialFocus?: "heading"; style?: CSSProperties; title: string; description?: string; busy?: boolean; closeLabel?: string;
  onClose: () => void; children: (close: () => void) => ReactNode;
}) {
  const { dialog, dismiss } = useModal(onClose);
  const titleId = useId(), descriptionId = useId();
  const close = () => { if (!busy) dismiss(); };
  return <dialog style={style} ref={dialog} className="design-system app-dialog" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
    onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}>
    <div className="app-dialog-heading"><h2 id={titleId} tabIndex={initialFocus === "heading" ? -1 : undefined} data-dialog-autofocus={initialFocus === "heading" ? "" : undefined}>{title}</h2>
      <button type="button" aria-label={closeLabel} disabled={busy} onClick={close}><X size={20} aria-hidden="true" /></button>
    </div>
    {description && <p id={descriptionId} className="app-dialog-description">{description}</p>}
    {children(close)}
  </dialog>;
}
