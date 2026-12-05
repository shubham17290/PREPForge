"use client";

import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/icon";

const CONTROL_BASE =
  "w-full rounded-md2 border border-line-strong bg-[color:var(--input-bg)] px-3.5 py-2.5 text-sm text-ink shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] placeholder:text-muted/65 transition-all duration-200 hover:border-muted/35 focus:border-primary/70 focus:outline-none focus:ring-4 focus:ring-primary/15 aria-[invalid=true]:border-danger/70 aria-[invalid=true]:ring-4 aria-[invalid=true]:ring-danger/10";

export interface FieldShellProps {
  id: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export function FieldShell({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
}: FieldShellProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={id} className="text-[13px] font-semibold text-ink/90">
          {label}
          {required && (
            <span className="ml-1 text-primary" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-center gap-1 text-xs text-danger">
          <Icon name="alert" size={13} />
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  mono?: boolean;
  leadingIcon?: "search" | "mail" | "lock" | "user";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id: providedId, label, hint, error, mono, leadingIcon, className, required, ...props },
  ref,
  ) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
    >
      <div className="relative">
        {leadingIcon && (
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted">
            <Icon name={leadingIcon} size={16} />
          </span>
        )}
        <input
          ref={ref}
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL_BASE,
            mono && "font-mono tabular-nums",
            leadingIcon && "pl-10",
            className,
          )}
          {...props}
        />
      </div>
    </FieldShell>
  );
});

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
  hint?: string;
  error?: string;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    { id: providedId, label, hint, error, className, required, ...props },
    ref,
  ) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const [show, setShow] = useState(false);
    const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
    return (
      <FieldShell
        id={id}
        label={label}
        hint={hint}
        error={error}
        required={required}
      >
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted">
            <Icon name="lock" size={16} />
          </span>
          <input
            ref={ref}
            id={id}
            type={show ? "text" : "password"}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(CONTROL_BASE, "pl-10 pr-12", className)}
            {...props}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            className="absolute inset-y-0 right-1.5 my-1.5 flex w-9 items-center justify-center rounded-sm2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Icon name={show ? "eye-off" : "eye"} size={16} />
          </button>
        </div>
      </FieldShell>
    );
  },
);

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    { id: providedId, label, hint, error, className, required, children, ...props },
    ref,
  ) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
    return (
      <FieldShell
        id={id}
        label={label}
        hint={hint}
        error={error}
        required={required}
      >
        <div className="relative">
          <select
            ref={ref}
            id={id}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              CONTROL_BASE,
              "cursor-pointer appearance-none pr-10 [&>option]:bg-surface [&>option]:text-ink",
              className,
            )}
            {...props}
          >
            {children}
          </select>
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-muted">
            <Icon name="chevron-down" size={15} />
          </span>
        </div>
      </FieldShell>
    );
  },
);

export interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
  hint?: string;
  error?: string;
}

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(
  function NumberInput({ className, ...props }, ref) {
    return (
      <Input
        ref={ref}
        type="number"
        inputMode="decimal"
        mono
        className={className}
        {...props}
      />
    );
  },
);

export { CONTROL_BASE };
