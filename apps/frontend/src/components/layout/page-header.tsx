import type { ReactNode } from "react";
import { Breadcrumb, type Crumb } from "@/components/layout/navigation";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  breadcrumbs?: readonly Crumb[];
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  badge?: ReactNode;
  className?: string;
}

export function PageHeader({
  breadcrumbs,
  eyebrow,
  title,
  description,
  actions,
  badge,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn("mb-8", className)}>
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumb items={breadcrumbs} />}
      <div
        className={cn(
          "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
          breadcrumbs && breadcrumbs.length > 0 && "mt-3",
        )}
      >
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
              {eyebrow}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[34px]">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-secondary">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </header>
  );
}
