// Cross-tab authentication sync via BroadcastChannel + `storage` event fallback.
//
// The session cookie is HttpOnly, so `storage` events cannot observe login or
// logout in another tab. Broadcasting lightweight intent envelopes lets other
// open tabs immediately clear their query cache on sign-out/401 and re-resolve
// the current user on account switch, without ever transmitting tokens or PII.
//
// Both transports carry the same envelope `id`; subscribers deduplicate by `id`
// so browsers supporting BroadcastChannel AND `storage` handle each intent once.

export type AuthChannelEvent = "signed-in" | "signed-out" | "profile-updated";

interface AuthEnvelope {
  readonly v: 1;
  readonly id: string;
  readonly event: AuthChannelEvent;
}

const CHANNEL_NAME = "prepforge-auth";
const STORAGE_KEY = "prepforge-auth-sync";
const MAX_SEEN_IDS = 32;

function isAuthEvent(value: unknown): value is AuthChannelEvent {
  return value === "signed-in" || value === "signed-out" || value === "profile-updated";
}

function parseEnvelope(value: unknown): AuthEnvelope | null {
  // Backwards/forward resilience: accept bare intent strings without an id.
  if (isAuthEvent(value)) return { v: 1, id: "", event: value };
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 3 || !keys.every((k) => k === "v" || k === "id" || k === "event")) {
    return null;
  }
  if (
    record["v"] === 1 &&
    typeof record["id"] === "string" &&
    record["id"].length > 0 &&
    record["id"].length <= 128 &&
    isAuthEvent(record["event"])
  ) {
    return { v: 1, id: record["id"], event: record["event"] };
  }
  return null;
}

function createEnvelope(event: AuthChannelEvent): AuthEnvelope {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return { v: 1, id: random, event };
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    // Accessing localStorage can throw SecurityError in blocked/partitioned frames.
    return null;
  }
}

export function publishAuthEvent(event: AuthChannelEvent): void {
  if (typeof window === "undefined") return;
  const envelope = createEnvelope(event);

  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(envelope);
      channel.close();
    } catch {
      // BroadcastChannel blocked — `storage` fallback below still notifies tabs.
    }
  }

  const storage = getStorage();
  if (storage) {
    try {
      // `storage` fires only in OTHER documents sharing this origin, never here.
      storage.setItem(STORAGE_KEY, JSON.stringify(envelope));
    } catch {
      // QuotaExceeded / SecurityError — BroadcastChannel (if any) already sent.
    }
  }
}

export function subscribeAuthEvents(handler: (event: AuthChannelEvent) => void): () => void {
  if (typeof window === "undefined") return () => {};

  const seenIds: string[] = [];
  const deliver = (raw: unknown) => {
    const envelope = parseEnvelope(raw);
    if (!envelope) return;
    if (envelope.id) {
      if (seenIds.includes(envelope.id)) return;
      seenIds.push(envelope.id);
      if (seenIds.length > MAX_SEEN_IDS) seenIds.shift();
    }
    handler(envelope.event);
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (message: MessageEvent<unknown>) => deliver(message.data);
    } catch {
      channel = null;
    }
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || typeof event.newValue !== "string") return;
    try {
      deliver(JSON.parse(event.newValue) as unknown);
    } catch {
      // Ignore malformed JSON written to the key.
    }
  };
  window.addEventListener?.("storage", onStorage);

  return () => {
    if (channel) {
      channel.onmessage = null;
      channel.close();
    }
    window.removeEventListener?.("storage", onStorage);
  };
}
