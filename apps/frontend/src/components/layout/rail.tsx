"use client";

// PD-2b — left icon rail: fixed 64px icon-only nav (desktop), user menu at bottom.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { NAV } from "@/lib/brand";
import { cn } from "@/lib/utils";

// ----------------------------------------------------------------------
// Icons
// ----------------------------------------------------------------------

/** Hand-drawn 24px stroke icons (stroke=currentColor). Each ≤3 subpaths. */
const ICON_DASHBOARD = "M4 11l8-7 8 7M6 9.5V20h12V9.5";

const PATHS: Record<string, string> = {
  dashboard: ICON_DASHBOARD,
  subjects:
    "M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5V5.5zM4 20.5A2.5 2.5 0 016.5 18H20",
  practice: "M13 2L4 14h6l-1 8 9-12h-6l1-8z",
  history: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
  bookmarks: "M7 3h10v18l-5-4-5 4V3z",
  mistakes: "M12 3L2 21h20L12 3zM12 10v4M12 17.5v.5",
  analytics: "M5 14v6M12 8v12M19 4v16",
  notes: "M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z",
  topics: "M4 4h7l9 9-7 7-9-9V4zM8.5 8.5h.01",
  questions: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 3.5M12 17v.5",
  audit: "M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h12M8 18h12",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  profile: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.5-6 8-6s8 2 8 6",
  logout: "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",
  login: "M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3",
};

const FALLBACK_PATH = ICON_DASHBOARD;

interface NavGlyphProps {
  readonly icon: string;
  readonly className?: string;
}

export const NavGlyph = memo(function NavGlyph({ icon, className = "size-6" }: NavGlyphProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      focusable="false"
    >
      <path d={PATHS[icon] ?? FALLBACK_PATH} />
    </svg>
  );
});

// ----------------------------------------------------------------------
// Route / icon helpers
// ----------------------------------------------------------------------

const ICON_BY_HREF: Record<string, string> = {
  "/dashboard": "dashboard",
  "/subjects": "subjects",
  "/admin/subjects": "subjects",
  "/practice": "practice",
  "/history": "history",
  "/bookmarks": "bookmarks",
  "/mistakes": "mistakes",
  "/analytics": "analytics",
  "/notes": "notes",
  "/admin/topics": "topics",
  "/admin/questions": "questions",
  "/admin/audit": "audit",
};

export function iconFor(href: string): string {
  return ICON_BY_HREF[href] ?? "dashboard";
}

export function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Canonical admin sections — mirrors the in-page Admin sections nav. */
export const ADMIN_LINKS = [
  { href: "/admin/subjects", label: "Admin subjects" },
  { href: "/admin/topics", label: "Admin topics" },
  { href: "/admin/questions", label: "Admin questions" },
  { href: "/admin/audit", label: "Audit log" },
] as const;

// ----------------------------------------------------------------------
// Sub-components
// ----------------------------------------------------------------------

interface RailLinkProps {
  readonly href: string;
  readonly label: string;
  readonly active: boolean;
}

function RailLink({ href, label, active }: RailLinkProps) {
  return (
    <li>
      <Link
        href={href}
        aria-label={label}
        title={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex size-11 items-center justify-center rounded-md2 transition-colors duration-150",
          active ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-2 hover:text-ink"
        )}
      >
        <NavGlyph icon={iconFor(href)} />
      </Link>
    </li>
  );
}

interface UserMenuProps {
  readonly displayName: string;
  readonly initial: string;
  readonly onLogout: () => void;
}

function UserMenu({ displayName, initial, onLogout }: UserMenuProps) {
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Derived state: menu is only "open" if it was opened at the current path.
  // Route change => openedAt !== pathname => auto-closes. No effect needed.
  const open = openedAt === pathname;

  const close = useCallback(() => setOpenedAt(null), []);
  const toggle = useCallback(
    () => setOpenedAt((prev) => (prev === pathname ? null : pathname)),
    [pathname]
  );

  // Close on outside click + Escape.
  // setState runs inside event listeners (not during effect body),
  // so it does NOT violate react-hooks/set-state-in-effect.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  return (
    <div ref={wrapperRef} className="relative">
      <div
        role="menu"
        aria-label="Account"
        hidden={!open}
        className="absolute bottom-0 left-full z-40 ml-2 w-44 rounded-md2 border border-line bg-surface p-1.5 shadow-med"
      >
        <p className="truncate px-2.5 py-1.5 text-xs text-muted" aria-hidden="true">
          {displayName}
        </p>
        <Link
          role="menuitem"
          href="/profile"
          onClick={close}
          className="flex items-center gap-2 rounded-sm2 px-2.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-2"
        >
          <NavGlyph icon="profile" className="size-5" />
          Profile
        </Link>
        <button
          role="menuitem"
          type="button"
          onClick={() => {
            close();
            onLogout();
          }}
          className="flex w-full items-center gap-2 rounded-sm2 px-2.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-2"
        >
          <NavGlyph icon="logout" className="size-5" />
          Log out
        </button>
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-label={`Account menu for ${displayName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Account"
        className="grid size-11 place-items-center rounded-full bg-[color:var(--accent-soft)] text-sm font-bold text-[color:var(--accent-ink)] transition-colors duration-150 hover:bg-surface-2"
      >
        <span aria-hidden="true">{initial}</span>
      </button>
    </div>
  );
}

// ----------------------------------------------------------------------
// Rail
// ----------------------------------------------------------------------

export function Rail() {
  const { user, status, logout } = useAuth();
  const pathname = usePathname();

  const authenticated = status === "authenticated";
  const isAdmin = user?.role === "admin";

  const displayName = user?.full_name ?? user?.email ?? "Account";
  const initial = (user?.full_name ?? user?.email ?? "U").slice(0, 1).toUpperCase();

  return (
    <nav
      aria-label="Primary"
      className="fixed left-0 top-0 z-30 hidden h-screen w-16 flex-col items-center border-r border-line bg-surface py-3 md:flex"
    >
      <Link
        href={authenticated ? "/dashboard" : "/"}
        aria-label="PREPForge home"
        title="PREPForge home"
        className="grid size-11 shrink-0 place-items-center rounded-md2 bg-[color:var(--accent)] text-lg font-bold text-fill-ink transition-colors duration-150 hover:bg-[color:var(--accent-strong)]"
      >
        <span aria-hidden="true">⚒</span>
      </Link>

      {authenticated && (
        <ul className="mt-4 flex flex-col items-center gap-1">
          {NAV.map((link) => (
            <RailLink
              key={link.href}
              href={link.href}
              label={link.label}
              active={isActiveRoute(pathname, link.href)}
            />
          ))}
        </ul>
      )}

      {authenticated && isAdmin && (
        <>
          <div aria-hidden="true" className="my-3 h-px w-10 bg-line" />
          <ul className="flex flex-col items-center gap-1">
            {ADMIN_LINKS.map((link) => (
              <RailLink
                key={link.href}
                href={link.href}
                label={link.label}
                active={isActiveRoute(pathname, link.href)}
              />
            ))}
          </ul>
        </>
      )}

      <div className="mt-auto flex flex-col items-center gap-2">
        {authenticated ? (
          <UserMenu displayName={displayName} initial={initial} onLogout={() => void logout()} />
        ) : (
          <Link
            href="/login"
            aria-label="Log in"
            title="Log in"
            className="flex size-11 items-center justify-center rounded-md2 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
          >
            <NavGlyph icon="login" />
          </Link>
        )}
      </div>
    </nav>
  );
}
