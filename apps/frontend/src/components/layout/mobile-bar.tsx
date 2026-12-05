"use client";
// Mobile bottom dock (<md): 4 primary tabs + "More" sheet with grouped links.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Modal } from "@/components/ui/overlay";
import { Icon } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  ADMIN_SECTION_NAV,
  REVIEW_NAV,
  WORKSPACE_NAV,
  isActiveRoute,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

const TABS = WORKSPACE_NAV;

export function MobileBar() {
  const { user, status, logout } = useAuth();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  if (status !== "authenticated") return null;

  const isStaff = user?.role === "admin" || user?.role === "moderator";
  const adminItems = ADMIN_SECTION_NAV.filter(
    (item) => !item.adminOnly || user?.role === "admin",
  );
  const moreActive =
    REVIEW_NAV.some((l) => isActiveRoute(pathname, l.href)) ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/profile");

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-[color:var(--surface-glass-strong)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <ul className="grid h-16 grid-cols-5">
          {TABS.map((tab) => {
            const active = isActiveRoute(pathname, tab.href);
            const isPractice = tab.href === "/practice";
            return (
              <li key={tab.href} className="flex">
                <Link
                  href={tab.href}
                  aria-label={tab.label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors",
                    active ? "text-primary" : "text-muted",
                  )}
                >
                  {isPractice ? (
                    <span
                      className={cn(
                        "-mt-4 flex h-11 w-11 items-center justify-center rounded-[14px] border text-fill-ink [background:var(--gradient-primary)] shadow-[0_6px_18px_-4px_rgb(var(--primary-rgb)/0.55)]",
                        active ? "border-primary/60" : "border-white/15",
                      )}
                    >
                      <Icon name={tab.icon} size={20} />
                    </span>
                  ) : (
                    <Icon name={tab.icon} size={20} />
                  )}
                  <span>{tab.label}</span>
                  {active && !isPractice && (
                    <span className="absolute top-0 h-0.5 w-6 rounded-full bg-primary" aria-hidden="true" />
                  )}
                </Link>
              </li>
            );
          })}
          <li className="flex">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="More options"
              aria-haspopup="dialog"
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold",
                moreActive ? "text-primary" : "text-muted",
              )}
            >
              <Icon name="menu" size={20} />
              More
              {moreActive && (
                <span className="absolute top-0 h-0.5 w-6 rounded-full bg-primary" aria-hidden="true" />
              )}
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={moreOpen} title="Menu" description={user?.email} onClose={() => setMoreOpen(false)}>
        <div className="mb-3 flex items-center justify-between rounded-md2 border border-line bg-surface-2/50 px-3.5 py-2.5">
          <span className="text-xs font-semibold text-muted">Appearance</span>
          <ThemeToggle />
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {REVIEW_NAV.map((link) => {
            const active = isActiveRoute(pathname, link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col gap-2 rounded-md2 border p-3.5 transition-colors",
                    active
                      ? "border-primary/35 bg-primary-soft text-accent-ink"
                      : "border-line bg-surface-2/40 text-ink hover:border-line-strong",
                  )}
                >
                  <Icon name={link.icon} size={18} className={active ? "text-primary" : "text-muted"} />
                  <span className="text-sm font-semibold">{link.label}</span>
                  <span className="text-[11px] leading-snug text-muted">{link.description}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        {isStaff && (
          <div className="mt-5">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Admin</p>
            <ul className="flex flex-col gap-1">
              {adminItems.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setMoreOpen(false)}
                    className="flex items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-2"
                  >
                    <Icon name={link.icon} size={17} className="text-muted" />
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-1 border-t border-line pt-3">
          <Link
            href="/profile"
            onClick={() => setMoreOpen(false)}
            className="flex items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-2"
          >
            <Icon name="user" size={17} className="text-muted" />
            Profile
          </Link>
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              void logout();
            }}
            className="flex w-full items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium text-danger hover:bg-danger-soft"
          >
            <Icon name="logout" size={17} />
            Log out
          </button>
        </div>
      </Modal>
    </>
  );
}
