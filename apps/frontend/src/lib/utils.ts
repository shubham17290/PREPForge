// Shared utility helpers.

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Conditionally composes Tailwind class names.
 *
 * Combines `clsx` (conditional / array / object syntax) with `tailwind-merge`
 * (resolves conflicts between Tailwind utilities so the *last* one wins).
 *
 * @example
 * cn("px-4 py-2", isActive && "bg-primary", { "opacity-50": disabled })
 * // => "px-4 py-2 bg-primary" (when active and not disabled)
 *
 * @example
 * // tailwind-merge resolves conflicts — later wins
 * cn("px-4", "px-6")  // => "px-6"
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
