"use client";

// PHASE 5 §6 — Button primitive.
// Variants: primary / secondary / danger / ghost / link
// Sizes: sm / md / lg / icon
// States: loading, disabled — full a11y + reduced-motion support.

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// -----------------------------------------------------------------------------
// Variants
// -----------------------------------------------------------------------------

const buttonVariants = cva(
  "touch-target relative inline-flex items-center justify-center gap-2 rounded-md2 font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-fill-ink hover:bg-[color:var(--primary-strong)] disabled:bg-primary-soft disabled:text-muted",
        secondary:
          "bg-surface text-ink border border-line hover:border-muted disabled:text-muted disabled:opacity-60",
        danger: "bg-danger text-fill-ink hover:brightness-90 disabled:opacity-50",
        ghost:
          "bg-transparent text-primary hover:bg-[color:var(--primary-soft)] disabled:text-muted",
        link: "bg-transparent text-primary underline-offset-4 hover:underline disabled:text-muted disabled:no-underline",
      },
      size: {
        sm: "h-9 px-3 text-sm",
        md: "h-11 px-5 text-[15px]",
        lg: "h-12 px-6 text-base",
        icon: "size-11 p-0",
      },
      block: {
        true: "w-full",
        false: "",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
      block: false,
    },
  }
);

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

type ButtonVariantProps = VariantProps<typeof buttonVariants>;
type ButtonSize = NonNullable<ButtonVariantProps["size"]>;

const spinnerSize: Record<ButtonSize, string> = {
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5",
  icon: "size-4",
};

export interface ButtonProps
  extends
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">,
    Omit<ButtonVariantProps, "size"> {
  readonly children?: ReactNode;
  readonly size?: ButtonSize;
  /** Shows a spinner and disables interaction. Width is preserved. */
  readonly loading?: boolean;
  /** Optional label to render beside the spinner while loading. */
  readonly loadingText?: string;
  /** Square button with only an icon. Requires `aria-label`. */
  readonly iconOnly?: boolean;
}

// -----------------------------------------------------------------------------
// Component
// -----------------------------------------------------------------------------

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size,
    block = false,
    loading = false,
    loadingText,
    iconOnly = false,
    type = "button",
    disabled,
    className,
    children,
    "aria-label": ariaLabel,
    ...rest
  },
  ref
) {
  const isDisabled = disabled || loading;
  const effectiveSize: ButtonSize = iconOnly && !size ? "icon" : (size ?? "md");

  // Dev-time guard: icon-only buttons must have an accessible name.
  if (process.env.NODE_ENV !== "production" && iconOnly && !ariaLabel) {
    console.warn("[Button] iconOnly=true requires an aria-label for accessibility.");
  }

  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      data-loading={loading || undefined}
      className={cn(buttonVariants({ variant, size: effectiveSize, block }), className)}
    >
      {/* Spinner overlays the (invisible) children to preserve width. */}
      {loading && (
        <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
          <span
            className={cn(
              "animate-spin rounded-full border-2 border-line border-t-current motion-reduce:animate-none",
              spinnerSize[effectiveSize]
            )}
          />
        </span>
      )}

      {/* Children keep the layout; hidden visually while loading. */}
      <span
        className={cn("inline-flex items-center gap-2", loading && !loadingText && "invisible")}
      >
        {children}
        {loading && loadingText && <span>{loadingText}</span>}
      </span>

      {/* Screen-reader announcement while loading. */}
      {loading && <span className="sr-only">Loading</span>}
    </button>
  );
});

Button.displayName = "Button";

export { buttonVariants };
