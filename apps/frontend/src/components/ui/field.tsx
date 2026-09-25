"use client";

// PHASE 5 §6 — Form controls: Input, PasswordInput, Select, NumberInput.

import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

// -----------------------------------------------------------------------------
// Field shell — label + control + hint/error
// -----------------------------------------------------------------------------

export interface FieldProps {
  readonly label: string;
  readonly error?: string;
  readonly hint?: string;
  readonly required?: boolean;
}

interface FieldShellProps extends FieldProps {
  readonly id: string;
  readonly children: ReactNode;
}

function FieldShell({ id, label, error, hint, required, children }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: string): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

// -----------------------------------------------------------------------------
// Shared control styling
// -----------------------------------------------------------------------------

const CONTROL_BASE =
  "touch-target w-full rounded-sm2 border bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-muted transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60";

// -----------------------------------------------------------------------------
// Input
// -----------------------------------------------------------------------------

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "required"> &
  FieldProps & {
    readonly mono?: boolean;
  };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, required, mono, id: idProp, className, ...rest },
  ref
) {
  const autoId = useId();
  const id = idProp ?? autoId;

  return (
    <FieldShell id={id} label={label} error={error} hint={hint} required={required}>
      <input
        {...rest}
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={cn(
          CONTROL_BASE,
          error ? "border-danger" : "border-line",
          mono && "font-mono",
          className
        )}
      />
    </FieldShell>
  );
});

Input.displayName = "Input";

// -----------------------------------------------------------------------------
// PasswordInput
// -----------------------------------------------------------------------------

export const PasswordInput = forwardRef<HTMLInputElement, InputProps>(function PasswordInput(
  { label, error, hint, required, id: idProp, className, ...rest },
  ref
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const [visible, setVisible] = useState(false);

  return (
    <FieldShell id={id} label={label} error={error} hint={hint} required={required}>
      <div className="relative">
        <input
          {...rest}
          ref={ref}
          id={id}
          type={visible ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(CONTROL_BASE, "pr-16", error ? "border-danger" : "border-line", className)}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-1 top-1/2 inline-flex min-h-11 -translate-y-1/2 items-center rounded px-2.5 text-xs font-medium text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </FieldShell>
  );
});

PasswordInput.displayName = "PasswordInput";

// -----------------------------------------------------------------------------
// Select
// -----------------------------------------------------------------------------

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "required" | "children"> &
  FieldProps & {
    readonly children?: ReactNode;
  };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, hint, required, id: idProp, className, children, ...rest },
  ref
) {
  const autoId = useId();
  const id = idProp ?? autoId;

  return (
    <FieldShell id={id} label={label} error={error} hint={hint} required={required}>
      <div className="relative">
        <select
          {...rest}
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(
            CONTROL_BASE,
            "appearance-none pr-9",
            error ? "border-danger" : "border-line",
            className
          )}
        >
          {children}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>
    </FieldShell>
  );
});

Select.displayName = "Select";

// -----------------------------------------------------------------------------
// NumberInput
// -----------------------------------------------------------------------------

export const NumberInput = forwardRef<HTMLInputElement, InputProps>(
  function NumberInput(props, ref) {
    return <Input {...props} ref={ref} inputMode="decimal" autoComplete="off" />;
  }
);

NumberInput.displayName = "NumberInput";
