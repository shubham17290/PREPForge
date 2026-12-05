"use client";

// Desktop workspace sidebar: collapsible (72px <-> 248px), grouped sections,
// persistent preference, keyboard-accessible account menu.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Icon, type IconName } from "@/components/ui/icon";
import { BrandLockup } from "@/components/layout/brand-logo";
import {
  ADMIN_SECTION_NAV,
  REVIEW_NAV,
  WORKSPACE_NAV,
  isActiveRoute,
  type NavEntry,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

const COLLAPSE_KEY = "prepforge-sidebar-collapsed";
const collapseListeners = new Set<() => void>();

function subscribeCollapse(cb: () => void) {
  collapseListeners.add(cb);
  return () => {
    collapseListeners.delete(cb);
  };
}
function getCollapseSnapshot(): boolean {
  return document.documentElement.dataset.sidebar === "collapsed";
}
function getServerCollapseSnapshot(): boolean {
  return false;
}

export function useSidebarCollapsed(): [boolean, () => void] {
  const collapsed = useSyncExternalStore(
    subscribeCollapse,
    getCollapseSnapshot,
    getServerCollapseSnapshot,
  );
  const toggle = useCallback(() => {
    const next = document.documentElement.dataset.sidebar !== "collapsed";
    if (next) {
      document.documentElement.dataset.sidebar = "collapsed";
    } else {
      delete document.documentElement.dataset.sidebar;
    }
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      // ignore storage failures
    }
    collapseListeners.forEach((cb) => cb());
  }, []);
  return [collapsed, toggle];
}

export const SIDEBAR_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("${COLLAPSE_KEY}")==="1"){document.documentElement.dataset.sidebar="collapsed";}}catch(e){}})();`;

// Backward-compatible exports for existing imports.
const ICON_BY_HREF: Record<string, IconName> = Object.fromEntries(
  [...WORKSPACE_NAV, ...REVIEW_NAV, ...ADMIN_SECTION_NAV].map((n) => [n.href, n.icon]),
);
export function iconFor(href: string): IconName {
  return ICON_BY_HREF[href] ?? "dashboard";
}
export { isActiveRoute };
export const ADMIN_LINKS = ADMIN_SECTION_NAV.filter((n) => !n.adminOnly).map((n) => ({
  href: n.href,
  label: `Admin ${n.label.toLowerCase()}`,
}));

export const NavGlyph = memo(function NavGlyph({
  icon,
  className = "size-5",
}: {
  icon: string;
  className?: string;
}) {
  return <Icon name={(icon in ICON_BY_HREF ? ICON_BY_HREF[icon] : (icon as IconName)) || "menu"} className={className} />;
});

function SidebarSection({
  title,
  items,
  collapsed,
  pathname,
}: {
  title: string;
  items: readonly NavEntry[];
  collapsed: boolean;
  pathname: string;
}) {
  return (
    <div className="mb-5">
      {!collapsed && (
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-muted/70">
          {title}
        </p>
      )}
      {collapsed && <div aria-hidden="true" className="mx-auto mb-2.5 h-px w-8 bg-line" />}
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const active = isActiveRoute(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-label={item.label}
                title={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-3 rounded-md2 px-3 py-2.5 text-[13.5px] font-medium transition-all duration-200",
                  collapsed && "justify-center px-0",
                  active
                    ? "border border-primary/25 bg-primary-soft text-accent-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                    : "border border-transparent text-muted hover:bg-surface-2/80 hover:text-ink",
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-[9px] top-2 bottom-2 w-[3px] rounded-full bg-primary shadow-[0_0_10px_rgb(var(--primary-rgb)/0.7)]"
                  />
                )}
                <Icon
                  name={item.icon}
                  size={18}
                  className={cn(
                    "shrink-0 transition-colors",
                    active ? "text-primary" : "text-muted group-hover:text-ink",
                  )}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AccountBlock({ collapsed }: { collapsed: boolean }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const open = openedAt === pathname;
  const close = useCallback(() => setOpenedAt(null), []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const displayName = user?.full_name || user?.email || "Account";
  const initial = displayName.slice(0, 1).toUpperCase();

  return (
    <div ref={wrapperRef} className="relative">
      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="animate-pop-in absolute bottom-full left-0 z-40 mb-2 w-60 rounded-md2 border border-line-strong bg-[color:var(--surface-glass-strong)] p-1.5 shadow-high backdrop-blur-xl"
        >
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
            <p className="truncate text-xs text-muted">{user?.email}</p>
          </div>
          <Link
            role="menuitem"
            href="/profile"
            onClick={close}
            className="mt-1 flex items-center gap-2.5 rounded-sm2 px-3 py-2 text-sm font-medium text-ink hover:bg-surface-2"
          >
            <Icon name="user" size={16} className="text-muted" />
            Profile &amp; preferences
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              close();
              void logout();
            }}
            className="flex w-full items-center gap-2.5 rounded-sm2 px-3 py-2 text-sm font-medium text-danger hover:bg-danger-soft"
          >
            <Icon name="logout" size={16} />
            Log out
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpenedAt((prev) => (prev === pathname ? null : pathname))}
        aria-label={`Account menu for ${displayName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={collapsed ? displayName : undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-md2 border border-line bg-surface-2/50 p-2 text-left transition-colors hover:border-line-strong hover:bg-surface-2",
          collapsed && "justify-center border-transparent bg-transparent p-1 hover:bg-surface-2",
        )}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md2 border border-primary/25 bg-gradient-to-br from-primary/25 to-iris/20 text-sm font-bold text-accent-ink">
          {initial}
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-ink">{displayName}</span>
              <span className="block truncate text-[11px] capitalize text-muted">{user?.role ?? "student"}</span>
            </span>
            <Icon name="chevron-down" size={14} className="text-muted" />
          </>
        )}
      </button>
    </div>
  );
}

export function Rail() {
  const { user, status } = useAuth();
  const pathname = usePathname();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();

  if (status !== "authenticated") return null;

  const isStaff = user?.role === "admin" || user?.role === "moderator";
  const adminItems = ADMIN_SECTION_NAV.filter(
    (item) => !item.adminOnly || user?.role === "admin",
  );

  return (
    <aside
      aria-label="Primary"
      className={cn(
        "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-[color:var(--surface-glass)] backdrop-blur-xl transition-[width] duration-300 ease-spring md:flex",
        collapsed ? "w-[76px] px-2.5" : "w-[244px] px-3.5",
      )}
    >
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-line",
          collapsed ? "justify-center" : "justify-between px-1.5",
        )}
      >
        <Link
          href="/dashboard"
          aria-label="PREPForge home"
          className="rounded-md2 focus-visible:outline-primary"
        >
          <BrandLockup compact={collapsed} markSize={36} />
        </Link>
      </div>

      <div className="scrollbar-none flex-1 overflow-y-auto py-4">
        <div className={cn("mb-5", collapsed && "px-0")}>
          <Link
            href="/practice"
            className={cn(
              "flex items-center justify-center gap-2 rounded-md2 border border-white/15 text-fill-ink shadow-[0_8px_20px_-10px_rgb(var(--primary-rgb)/0.6)] [background:var(--gradient-primary)] transition-all hover:brightness-110",
              collapsed ? "h-11 w-11" : "h-10 w-full px-4 text-sm font-semibold",
            )}
            aria-label="New practice session"
            title="New practice session"
          >
            <Icon name="sparkles" size={16} />
            {!collapsed && <span>New practice</span>}
          </Link>
        </div>

        <SidebarSection title="Workspace" items={WORKSPACE_NAV} collapsed={collapsed} pathname={pathname} />
        <SidebarSection title="Review & Insights" items={REVIEW_NAV} collapsed={collapsed} pathname={pathname} />
        {isStaff && (
          <SidebarSection title="Admin" items={adminItems} collapsed={collapsed} pathname={pathname} />
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-line py-3">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "flex h-9 w-full items-center gap-2 rounded-md2 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink",
            collapsed ? "justify-center" : "px-3",
          )}
        >
          <Icon name={collapsed ? "chevron-right" : "chevron-left"} size={16} />
          {!collapsed && <span>Collapse</span>}
        </button>
        <AccountBlock collapsed={collapsed} />
      </div>
    </aside>
  );
}
