import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/states";

export const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold select-none transition-all duration-200 ease-spring focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-45 active:scale-[0.98]",
  {
    variants: {
      variant: {
        primary:
          "border border-white/15 text-fill-ink shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_8px_20px_-8px_rgb(var(--primary-rgb)/0.55)] [background:var(--gradient-primary)] hover:brightness-110 hover:shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_10px_28px_-6px_rgb(var(--primary-rgb)/0.6)]",
        forge:
          "border border-white/20 text-[#1c1204] shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_8px_22px_-8px_rgb(var(--forge-rgb)/0.5)] [background:var(--gradient-forge)] hover:brightness-105",
        secondary:
          "border border-line-strong bg-surface-2/70 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] hover:border-primary/45 hover:bg-surface-3/70 hover:text-ink",
        danger:
          "border border-white/10 text-white shadow-[0_8px_20px_-8px_rgb(var(--danger-rgb)/0.5)] [background:var(--gradient-danger)] hover:brightness-110",
        ghost:
          "border border-transparent text-muted hover:border-line hover:bg-surface-2/70 hover:text-ink",
        link: "h-auto min-h-0 px-0 py-0 text-primary hover:text-accent-ink hover:underline underline-offset-4",
      },
      size: {
        sm: "min-h-9 rounded-sm2 px-3.5 text-xs",
        md: "min-h-10.5 min-h-[42px] rounded-md2 px-4 text-sm",
        lg: "min-h-12 rounded-md2 px-6 text-[15px]",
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
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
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
