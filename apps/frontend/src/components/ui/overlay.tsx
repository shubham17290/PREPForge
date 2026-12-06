"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";

export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  closing?: boolean;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const emptySubscribe = () => () => {};
function useIsMounted(): boolean {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}

const TOAST_STYLES: Record<
  ToastTone,
  { icon: IconName; classes: string; bar: string }
> = {
  success: {
    icon: "check-circle",
    classes: "border-success/35 text-[color:var(--success)]",
    bar: "bg-success",
  },
  error: {
    icon: "x-circle",
    classes: "border-danger/35 text-[color:var(--danger)]",
    bar: "bg-danger",
  },
  info: {
    icon: "info",
    classes: "border-line text-ink",
    bar: "bg-primary",
  },
};

const TOAST_DURATION_MS = 3_600;
const TOAST_EXIT_MS = 150;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const mounted = useIsMounted();
  const counter = useRef(0);
  const timersRef = useRef(new Map<number, { auto: number; exit?: number }>());

  const clearTimers = useCallback((id: number) => {
    const timers = timersRef.current.get(id);
    if (!timers) return;
    window.clearTimeout(timers.auto);
    if (timers.exit !== undefined) window.clearTimeout(timers.exit);
    timersRef.current.delete(id);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const entry of timers.values()) {
        window.clearTimeout(entry.auto);
        if (entry.exit !== undefined) window.clearTimeout(entry.exit);
      }
      timers.clear();
    };
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      const existing = timersRef.current.get(id);
      if (!existing || existing.exit !== undefined) return;
      window.clearTimeout(existing.auto);
      setToasts((list) => list.map((t) => (t.id === id ? { ...t, closing: true } : t)));
      existing.exit = window.setTimeout(() => {
        clearTimers(id);
        setToasts((list) => list.filter((t) => t.id !== id));
      }, TOAST_EXIT_MS);
    },
    [clearTimers],
  );

  const scheduleAutoDismiss = useCallback(
    (id: number) => {
      const auto = window.setTimeout(() => dismiss(id), TOAST_DURATION_MS);
      timersRef.current.set(id, { auto });
    },
    [dismiss],
  );

  const notify = useCallback(
    (message: string, tone: ToastTone = "info") => {
      // Deduplicate identical active toasts — rapid saves refresh the timer
      // instead of stacking duplicate notifications.
      const duplicate = toasts.find((t) => !t.closing && t.message === message && t.tone === tone);
      if (duplicate) {
        clearTimers(duplicate.id);
        scheduleAutoDismiss(duplicate.id);
        return;
      }
      const id = ++counter.current;
      setToasts((list) => [...list.filter((t) => !t.closing).slice(-2), { id, message, tone }]);
      scheduleAutoDismiss(id);
    },
    [clearTimers, scheduleAutoDismiss, toasts],
  );

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      {mounted &&
        createPortal(
          <div
            aria-live="polite"
            aria-atomic="false"
            className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex flex-col items-center gap-2.5 sm:bottom-6 sm:left-auto sm:right-6 sm:items-end md:bottom-6"
          >
            {toasts.map((toast) => {
              const style = TOAST_STYLES[toast.tone];
              return (
                <div
                  key={toast.id}
                  role={toast.tone === "error" ? "alert" : "status"}
                  className={cn(
                    "pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-md2 border bg-surface-2 px-4 py-3.5 text-sm shadow-high",
                    toast.closing ? "animate-toast-out" : "animate-toast-in",
                    style.classes,
                  )}
                >
                  <span
                    className={cn("absolute inset-y-0 left-0 w-1", style.bar)}
                    aria-hidden="true"
                  />
                  <Icon name={style.icon} size={18} className="mt-0.5 shrink-0" />
                  <p className="flex-1 font-medium text-ink">{toast.message}</p>
                  <button
                    type="button"
                    onClick={() => dismiss(toast.id)}
                    aria-label="Dismiss notification"
                    className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm2 text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

export interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  role?: "dialog" | "alertdialog";
  wide?: boolean;
  footer?: ReactNode;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Ref-counted body scroll lock so nested/stacked modals never unlock early,
// with scrollbar-width compensation to prevent horizontal layout shift.
let scrollLockCount = 0;
const openModalStack: symbol[] = [];
let savedBodyOverflow = "";
let savedBodyPaddingRight = "";

function lockBodyScroll(): void {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    savedBodyPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      const computed = Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.paddingRight = `${computed + scrollbarWidth}px`;
    }
    document.body.style.overflow = "hidden";
  }
  scrollLockCount += 1;
}

function unlockBodyScroll(): void {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
    document.body.style.paddingRight = savedBodyPaddingRight;
  }
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  wide = false,
  footer,
  role = "dialog",
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const [modalId] = useState(() => Symbol("modal"));
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const mounted = useIsMounted();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const autofocusTarget = panel?.querySelector<HTMLElement>("[data-autofocus]");
    (autofocusTarget ?? panel)?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (openModalStack[openModalStack.length - 1] !== modalId) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (openModalStack[openModalStack.length - 1] !== modalId) return;
      if (e.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (items.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    lockBodyScroll();
    openModalStack.push(modalId);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      const idx = openModalStack.lastIndexOf(modalId);
      if (idx !== -1) openModalStack.splice(idx, 1);
      unlockBodyScroll();
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus?.();
    };
  }, [open, modalId]);

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className="animate-overlay-in absolute inset-0 bg-[color:var(--overlay-bg)]"
        onClick={() => {
          if (openModalStack[openModalStack.length - 1] === modalId) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "animate-pop-in relative z-10 max-h-[92dvh] w-full overflow-y-auto rounded-t-lg2 border border-line bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-high outline-none sm:rounded-lg2 sm:pb-6",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-sm text-secondary">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="-mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="x" size={16} />
          </button>
        </div>
        {children}
        {footer && (
          <div className="mt-6 flex justify-end gap-2 border-t border-line pt-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Accessible destructive/unsaved-work confirmation built on the focus-trapped Modal. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Discard changes",
  cancelLabel = "Keep editing",
  destructive = true,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} title={title} description={description} onClose={onCancel} role="alertdialog">
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={loading} data-autofocus>
          {cancelLabel}
        </Button>
        <Button
          variant={destructive ? "danger" : "primary"}
          onClick={onConfirm}
          loading={loading}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
