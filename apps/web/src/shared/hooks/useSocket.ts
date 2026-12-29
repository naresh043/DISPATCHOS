import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { webEnv } from '@/app/env';

export type SocketConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export function resolveSocketOrigin(): string {
  const apiUrl = webEnv.VITE_API_BASE_URL;
  if (apiUrl.startsWith('http://') || apiUrl.startsWith('https://')) {
    try {
      return new URL(apiUrl).origin;
    } catch {
      return window.location.origin;
    }
  }
  return window.location.origin;
}

export interface UseSocketOptions {
  token?: string | null;
  organizationId?: string | null;
  trackingToken?: string | null;
  enabled?: boolean;
}

/**
 * Connects cleanly to DispatchOS's Socket.IO gateway in either:
 * - authenticated JWT mode (`token`)
 * - zero-PII public tracking mode (`trackingToken`)
 */
export function useSocket(options: UseSocketOptions): {
  socket: Socket | null;
  status: SocketConnectionStatus;
} {
  const { token, organizationId, trackingToken, enabled = true } = options;
  const socketRef = useRef<Socket | null>(null);
  const [socketState, setSocketState] = useState<Socket | null>(null);
  const [status, setStatus] = useState<SocketConnectionStatus>('disconnected');

  const canConnect = enabled && Boolean(token || trackingToken);

  useEffect(() => {
    if (!canConnect) {
      setStatus('disconnected');
      setSocketState(null);
      return undefined;
    }

    // Avoid opening real WebSockets inside jsdom unit test environments unless explicitly mocked
    if (
      typeof navigator !== 'undefined' &&
      /jsdom/i.test(navigator.userAgent)
    ) {
      setStatus('disconnected');
      return undefined;
    }

    setStatus('connecting');
    const origin = resolveSocketOrigin();
    const authPayload = token
      ? { token, ...(organizationId ? { organizationId } : {}) }
      : { trackingToken };

    const client = io(origin, {
      auth: authPayload,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 8,
      reconnectionDelay: 1_500,
    });

    socketRef.current = client;
    setSocketState(client);

    const onConnect = () => setStatus('connected');
    const onDisconnect = () => setStatus('disconnected');
    const onConnectError = () => setStatus('disconnected');

    client.on('connect', onConnect);
    client.on('disconnect', onDisconnect);
    client.on('connect_error', onConnectError);

    return () => {
      client.off('connect', onConnect);
      client.off('disconnect', onDisconnect);
      client.off('connect_error', onConnectError);
      client.disconnect();
      socketRef.current = null;
      setSocketState(null);
      setStatus('disconnected');
    };
  }, [canConnect, token, organizationId, trackingToken]);

  return { socket: socketState, status };
}
