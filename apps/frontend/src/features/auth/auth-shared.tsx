"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BrandLockup } from "@/components/layout/brand-logo";

export interface AuthCardProps {
  readonly title: string;
  readonly subtitle: string;
  readonly children: ReactNode;
}

const ASSURANCES: ReadonlyArray<{ icon: IconName; title: string; desc: string }> = [
  {
    icon: "shield",
    title: "Official GATE marking",
    desc: "−1/3 & −2/3 on MCQs, zero negative on MSQ & NAT.",
  },
  {
    icon: "target",
    title: "Weak-topic radar",
    desc: "See accuracy per topic and launch focused recovery sets.",
  },
  {
    icon: "clock",
    title: "Exam-realistic timed mocks",
    desc: "Sealed verdicts, palette navigation & auto-submit.",
  },
];

export function AuthCard({ title, subtitle, children }: AuthCardProps) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-2">
      {/* Brand / value panel */}
      <aside className="hidden border-r border-line-subtle bg-bg px-12 py-10 lg:flex lg:flex-col lg:justify-between xl:px-16">
        <Link href="/" className="w-fit rounded-md2">
          <BrandLockup markSize={32} />
        </Link>

        <div className="max-w-md">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
            GATE CS &amp; IT · PYQ Workspace
          </p>
          <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-ink xl:text-[42px]">
            Practice deliberately. Measure honestly.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-secondary">
            One calm workspace for previous year questions, timed mock sessions, and focused
            revision.
          </p>
          <ul className="mt-10 space-y-5 border-t border-line-subtle pt-8">
            {ASSURANCES.map((item) => (
              <li key={item.title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md2 border border-line bg-surface text-secondary">
                  <Icon name={item.icon} size={15} />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-secondary">{item.desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-muted">
          Built for aspirants, by aspirants. Your progress syncs across sessions.
        </p>
      </aside>

      {/* Form panel */}
      <main id="main-content" className="flex min-h-dvh flex-col px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="rounded-md2 lg:invisible">
            <BrandLockup markSize={30} />
          </Link>
          <div className="flex items-center gap-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md2 px-2.5 py-1.5 text-xs text-secondary transition-colors hover:text-ink"
            >
              <Icon name="arrow-left" size={14} />
              Home
            </Link>
            <ThemeToggle />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10 sm:py-12">
          <div className="w-full max-w-[400px]">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-secondary">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}

AuthCard.displayName = "AuthCard";

export { describeError, EMPTY_FORM_ERROR } from "./auth-errors";
export type { FormErrorState } from "./auth-errors";

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-md2 border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm font-medium text-danger"
    >
      <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function SuccessBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-md2 border border-line bg-surface px-3.5 py-3 text-sm text-secondary"
    >
      <Icon name="check-circle" size={17} className="mt-0.5 shrink-0 text-ink" />
      <span>{children}</span>
    </div>
  );
}

// ─── Login ──────────────────────────────────────────────────────────────────
