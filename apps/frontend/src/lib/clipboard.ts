// Clipboard utilities — copy text with SSR safety + fallback.
//
// Design notes:
// - `navigator.clipboard` requires a secure context (HTTPS / localhost).
//   In insecure contexts (HTTP on LAN IPs) we fall back to the legacy
//   `document.execCommand("copy")` path.
// - Returns a boolean instead of throwing so callers can show a toast
//   without try/catch boilerplate.

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface CopyResult {
  readonly success: boolean;
  /** Optional human-readable reason if the copy failed. */
  readonly reason?: string;
}

// -----------------------------------------------------------------------------
// Fallback (legacy)
// -----------------------------------------------------------------------------

function legacyCopy(text: string): boolean {
  if (typeof document === "undefined") return false;

  // Use a textarea off-screen — input elements cannot be selected
  // reliably across browsers.
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";

  document.body.appendChild(textarea);

  const selection = document.getSelection();
  const previousRange =
    selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  let succeeded = false;
  try {
    succeeded = document.execCommand("copy");
  } catch {
    succeeded = false;
  }

  document.body.removeChild(textarea);

  // Restore the previous selection so the user doesn't lose focus.
  if (previousRange && selection) {
    selection.removeAllRanges();
    selection.addRange(previousRange);
  }

  return succeeded;
}

// -----------------------------------------------------------------------------
// Public API
// -----------------------------------------------------------------------------

/**
 * Returns `true` if the Clipboard API is available in this environment.
 */
export function isClipboardAvailable(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    typeof navigator.clipboard !== "undefined" &&
    typeof navigator.clipboard.writeText === "function"
  );
}

/**
 * Copies `text` to the clipboard.
 *
 * @example
 * const { success } = await copyToClipboard(inviteCode);
 * if (success) toast.success("Copied!");
 */
export async function copyToClipboard(text: string): Promise<CopyResult> {
  if (!text) {
    return { success: false, reason: "Nothing to copy." };
  }

  // Modern path — available on HTTPS / localhost.
  if (isClipboardAvailable()) {
    try {
      await navigator.clipboard.writeText(text);
      return { success: true };
    } catch (error) {
      // Permission denied / user dismissed — try the fallback.
      const reason =
        error instanceof Error ? error.message : "Clipboard write failed";
      if (legacyCopy(text)) return { success: true };
      return { success: false, reason };
    }
  }

  // Fallback path — insecure context or older browser.
  if (legacyCopy(text)) return { success: true };

  return {
    success: false,
    reason: "Clipboard is not available in this environment.",
  };
}

/**
 * Reads text from the clipboard. Requires user permission and a secure
 * context — most browsers will show a prompt the first time.
 *
 * @example
 * const text = await readFromClipboard();
 */
export async function readFromClipboard(): Promise<string | null> {
  if (typeof navigator === "undefined") return null;
  if (
    typeof navigator.clipboard === "undefined" ||
    typeof navigator.clipboard.readText !== "function"
  ) {
    return null;
  }
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
