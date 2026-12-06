"use client";

import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/overlay";

export function OfflineBanner({ online }: { readonly online: boolean }) {
  if (online) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-xs font-medium text-warning"
    >
      You&apos;re offline — your selections stay on this page and will save automatically when you
      reconnect.
    </div>
  );
}

const SHORTCUT_ROWS: ReadonlyArray<{ keys: readonly string[]; action: string }> = [
  { keys: ["←", "→"], action: "Previous / next question (saves current answer)" },
  { keys: ["1", "–", "6"], action: "Select or toggle option A–F (MCQ / MSQ)" },
  { keys: ["M"], action: "Mark question for review" },
  { keys: ["B"], action: "Bookmark / unbookmark question" },
  { keys: ["?"], action: "Show or hide this shortcut guide" },
  { keys: ["Esc"], action: "Close open dialog" },
];

export function ShortcutHelpDialog({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title="Keyboard shortcuts"
      description="Work through the entire session without leaving the keyboard. Shortcuts pause while typing in numeric or note fields."
      onClose={onClose}
    >
      <ul className="divide-y divide-line-subtle rounded-md2 border border-line-subtle">
        {SHORTCUT_ROWS.map((row) => (
          <li
            key={row.action}
            className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm"
          >
            <span className="text-secondary">{row.action}</span>
            <span className="flex shrink-0 items-center gap-1">
              {row.keys.map((k, i) => (
                <kbd key={`${row.action}-${i}`} className="kbd">
                  {k}
                </kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted">
        <Icon name="info" size={14} className="mt-0.5 shrink-0" />
        NAT questions use direct keyboard entry in the answer field. Verdicts in timed sessions stay
        sealed until you submit.
      </p>
    </Modal>
  );
}
