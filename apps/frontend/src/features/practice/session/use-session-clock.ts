"use client";
// Server-anchored session clock: countdown (timed) or elapsed (untimed).
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SessionState } from "@/types/api";
import { estimateClockOffset } from "./session-model";

export interface SessionClock {
  /** Seconds remaining (timed) or elapsed (untimed), on server time. */
  displaySeconds: number;
  /** Timed session reached zero while still live. */
  timeUp: boolean;
  isLiveSession: boolean;
  /** Calibrate against a server response (server_time + request timing). */
  syncClock: (serverTime: string | undefined, sentAt: number, receivedAt: number) => void;
}

export function useSessionClock(state: SessionState | null): SessionClock {
  const [now, setNow] = useState(0);
  // Server clock minus device clock (ms). The countdown runs on server time so a
  // skewed device clock can neither submit early nor keep inputs live past the deadline.
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const syncClock = useCallback(
    (serverTime: string | undefined, sentAt: number, receivedAt: number) => {
      setClockOffsetMs(estimateClockOffset(serverTime, sentAt, receivedAt));
      setNow(receivedAt);
    },
    [],
  );

  const isLiveSession = state?.status === "in_progress";
  useEffect(() => {
    if (!isLiveSession) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [isLiveSession]);

  const displaySeconds = useMemo(() => {
    if (!state) return 0;
    const serverNow = now + clockOffsetMs;
    if (state.timed && state.expires_at) {
      return Math.max(0, Math.ceil((new Date(state.expires_at).getTime() - serverNow) / 1000));
    }
    return Math.max(0, Math.floor((serverNow - new Date(state.started_at).getTime()) / 1000));
  }, [state, now, clockOffsetMs]);

  const timeUp = Boolean(isLiveSession && state?.timed && state.expires_at && displaySeconds <= 0);

  return { displaySeconds, timeUp, isLiveSession, syncClock };
}
