import { X } from "lucide-react";
import { useContext } from "react";
import { createPortal } from "react-dom";
import { ExerciseWorkbench, type WorkbenchView } from "../exercise-workspace/ExerciseWorkbench";
import { PracticeHeading } from "../exercise-workspace/PracticeHeading";
import type { AssistantExercise } from "./conversations";
import { PlaybackContext } from "../practice/PlaybackGroup";
import { PracticeKeyboardScope } from "../practice/usePracticeShortcuts";
import { useModal } from "../ui/useModal";

export default function ExerciseDialog({ item, onClose }: { item: AssistantExercise; onClose: () => void }) {
  return <ExerciseWorkbench initial={item} origin={{ source: "ai", exerciseId: item.id, title: item.name }}>
    {view => <PracticeDialog view={view} onClose={onClose} />}
  </ExerciseWorkbench>;
}

function PracticeDialog({ view, onClose }: { view: WorkbenchView; onClose: () => void }) {
  const playback = useContext(PlaybackContext);
  const { dialog, dismiss } = useModal(onClose);
  async function close() {
    if (view.discard && !await view.discard()) return;
    playback?.stop();
    dismiss();
  }
  return createPortal(<dialog ref={dialog} className="design-system assistant-practice" aria-label="练习"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); void close(); }}>
    <PracticeKeyboardScope value={dialog}>
      <PracticeHeading title={view.title} history={view.editing ? undefined : view.history}>
        {view.editAction}
        <button className="practice-close" type="button" aria-label="关闭练习" data-dialog-autofocus onClick={close}>
          <X size={22} aria-hidden="true" />
        </button>
      </PracticeHeading>
      {view.content}
    </PracticeKeyboardScope>
  </dialog>, document.body);
}
