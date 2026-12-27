import { useState } from "react";
import { Modal } from "../ui/Modal";
import { useConversationChange, type ConversationSummary } from "./conversations";

interface ConversationDialogProps {
  action: "rename" | "delete";
  conversation: ConversationSummary;
  onClose: () => void;
  onDeleted: () => void;
}

export function ConversationDialog({ action, conversation, onClose, onDeleted }: ConversationDialogProps) {
  const [draft, setDraft] = useState(conversation.title);
  const change = useConversationChange();
  const deleting = action === "delete";
  const title = draft.trim();
  const tooLong = Array.from(title).length > 40;
  const disabled = change.isPending || (!deleting && (!title || tooLong || title === conversation.title));

  return <Modal title={deleting ? "删除对话" : "重命名对话"} busy={change.isPending} onClose={onClose}
    description={deleting ? `将删除「${conversation.title}」及其全部消息。此操作无法撤销。` : undefined}>
    {close => <form onSubmit={event => {
      event.preventDefault();
      if (disabled) return;
      const id = conversation.id;
      change.mutate(deleting ? { action, id } : { action, id, title }, {
        onSuccess() {
          if (deleting) onDeleted();
          onClose();
        },
      });
    }}>
      {!deleting && <input aria-label="对话标题" data-dialog-autofocus value={draft} disabled={change.isPending}
        onChange={event => setDraft(event.target.value)} />}
      {tooLong && <p className="app-dialog-error" role="alert">标题最多 40 个字符。</p>}
      {change.error && <p className="app-dialog-error" role="alert">{change.error.message}</p>}
      <div className="app-dialog-footer">
        <button type="button" data-dialog-autofocus={deleting || undefined} disabled={change.isPending} onClick={close}>取消</button>
        <button type="submit" disabled={disabled} className={deleting ? "app-dialog-danger" : "app-dialog-primary"}>
          {deleting ? "删除" : "保存"}
        </button>
      </div>
    </form>}
  </Modal>;
}
