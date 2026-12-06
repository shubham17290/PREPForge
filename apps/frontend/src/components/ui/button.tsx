import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/states";

export const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium select-none transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-60",
  {
    variants: {
      variant: {
        primary:
          "border border-primary bg-primary text-fill-ink hover:bg-primary-strong hover:border-primary-strong",
        forge:
          "border border-primary bg-primary text-fill-ink hover:bg-primary-strong hover:border-primary-strong",
        secondary:
          "border border-line bg-surface-2 text-ink hover:bg-surface-3 hover:border-line-strong",
        danger:
          "border border-danger/30 bg-danger-soft text-danger hover:border-danger/50",
        ghost:
          "border border-transparent text-secondary hover:bg-surface-2 hover:text-ink",
        link: "h-auto min-h-0 px-0 py-0 text-ink hover:text-secondary hover:underline underline-offset-4",
      },
      size: {
        sm: "min-h-9 rounded-md2 px-3 text-xs",
        md: "min-h-10 rounded-md2 px-4 text-sm",
        lg: "min-h-11 rounded-md2 px-5 text-sm",
        icon: "h-10 w-10 rounded-md2 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant,
    size,
    loading = false,
    disabled,
    children,
    type = "button",
    onClick,
    ...props
  },
  ref,
) {
  // Keep native `disabled` strictly for non-interactive states. While `loading`
  // we use aria-disabled + a click guard so an activated button retains focus
  // instead of blurring to <body> mid-request (WAI-ARIA async button pattern).
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled}
      aria-disabled={disabled || loading || undefined}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (disabled || loading) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
      }}
      {...props}
    >
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size="sm" />
        </span>
      )}
      <span
        className={cn(
          "inline-flex items-center justify-center gap-2",
          loading && "invisible",
        )}
      >
        {children}
      </span>
    </button>
  );
});
