"use client";
// PD-2b — mobile bottom tab bar (<md): 5 slots, "More" opens a sheet.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Modal } from "@/components/ui/overlay";
import { ADMIN_LINKS, NavGlyph, iconFor, isActiveRoute } from "@/components/layout/rail";

const TABS = [
  { href: "/dashboard", label: "Home" },
  { href: "/practice", label: "Practice" },
  { href: "/subjects", label: "Subjects" },
  { href: "/history", label: "History" },
] as const;

const SHEET_LINKS = [
  { href: "/bookmarks", label: "Bookmarks" },
  { href: "/mistakes", label: "Mistakes" },
  { href: "/analytics", label: "Analytics" },
  { href: "/notes", label: "Notes" },
] as const;

export function MobileBar() {
  const { user, status, logout } = useAuth();
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const authenticated = status === "authenticated";
  const isAdmin = user?.role === "admin";

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:hidden"
      >
        {authenticated ? (
          <ul className="grid h-14 grid-cols-5 pb-[env(safe-area-inset-bottom)]">
            {TABS.map((tab) => {
              const active = isActiveRoute(pathname, tab.href);
              return (
                <li key={tab.href} className="flex">
                  <Link
                    href={tab.href}
                    aria-label={tab.label}
                    aria-current={active ? "page" : undefined}
                    className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors duration-150 ${active ? "text-primary" : "text-muted"}`}
                  >
                    <NavGlyph icon={iconFor(tab.href)} className="size-6" />
                    {tab.label}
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
                className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-muted transition-colors duration-150"
              >
                <NavGlyph icon="more" className="size-6" />
                More
              </button>
            </li>
          </ul>
        ) : (
          <ul className="grid h-14 grid-cols-2 pb-[env(safe-area-inset-bottom)]">
            <li className="flex">
              <Link
                href="/login"
                className="flex flex-1 items-center justify-center text-sm font-medium text-muted"
              >
                Log in
              </Link>
            </li>
            <li className="flex">
              <Link
                href="/register"
                className="flex flex-1 items-center justify-center text-sm font-medium text-primary"
              >
                Create account
              </Link>
            </li>
          </ul>
        )}
      </nav>

      <Modal open={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
        <ul className="flex flex-col gap-1">
          {SHEET_LINKS.map((link) => {
            const active = isActiveRoute(pathname, link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${active ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-2"}`}
                >
                  <NavGlyph icon={iconFor(link.href)} className="size-5" />
                  {link.label}
                </Link>
              </li>
            );
          })}
          {isAdmin && (
            <>
              <li aria-hidden="true" className="my-1 h-px bg-line" />
              {ADMIN_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setMoreOpen(false)}
                    className="flex items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-2"
                  >
                    <NavGlyph icon={iconFor(link.href)} className="size-5" />
                    {link.label}
                  </Link>
                </li>
              ))}
            </>
          )}
          <li aria-hidden="true" className="my-1 h-px bg-line" />
          <li>
            <Link
              href="/profile"
              onClick={() => setMoreOpen(false)}
              className="flex items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-2"
            >
              <NavGlyph icon="profile" className="size-5" />
              Profile
            </Link>
          </li>
          <li>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                void logout();
              }}
              className="flex w-full items-center gap-3 rounded-md2 px-3 py-2.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-surface-2"
            >
              <NavGlyph icon="logout" className="size-5" />
              Log out
            </button>
          </li>
        </ul>
      </Modal>
    </>
  );
}
