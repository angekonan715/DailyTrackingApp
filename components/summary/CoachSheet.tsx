"use client";

import CoachChat from "@/components/summary/CoachChat";

export default function CoachSheet({
  today,
  open,
  onClose,
}: {
  today: string;
  open: boolean;
  onClose: () => void;
}) {
  if (!open || !today) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#241c16]/30" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Ask"
        className="sheet max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-card px-4 pb-8 pt-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="reading text-2xl font-normal">Ask</h2>
          <button type="button" onClick={onClose} className="min-h-11 px-2 text-sm text-muted">
            Close
          </button>
        </div>
        <CoachChat today={today} />
      </div>
    </div>
  );
}
