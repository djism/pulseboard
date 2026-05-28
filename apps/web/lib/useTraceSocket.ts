"use client";

import { useEffect, useRef, useState } from "react";

type TracePayload = Record<string, unknown>;
export type ConnectionStatus = "connected" | "reconnecting" | "disconnected";

export function useTraceSocket(onTrace: (trace: TracePayload) => void): ConnectionStatus {
  const onTraceRef = useRef(onTrace);
  onTraceRef.current = onTrace;

  const [status, setStatus] = useState<ConnectionStatus>("disconnected");

  useEffect(() => {
    let ws: WebSocket;
    let reconnectTimer: ReturnType<typeof setTimeout>;
    let cancelled = false; // guards against stale onclose firing after cleanup

    function connect() {
      ws = new WebSocket("ws://localhost:3001");

      ws.onopen = () => {
        if (!cancelled) setStatus("connected");
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data as string) as TracePayload;
          onTraceRef.current(payload);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        // React StrictMode runs cleanup → remount; onclose fires after cleanup
        // has already set cancelled=true. Without this guard a stale reconnect
        // timer would open a second connection alongside the remount's connection,
        // causing every broadcast to be received twice (duplicate table rows).
        if (cancelled) return;
        setStatus("reconnecting");
        reconnectTimer = setTimeout(connect, 3000);
      };
    }

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  return status;
}
