import { AUTHORIZATION_PARAMETER } from '@jellyfin/sdk/lib/constants';

export interface JellyfinSocketMessage {
  MessageType: string;
  Data?: unknown;
}

export type SocketEventHandler = (message: JellyfinSocketMessage) => void;

export class ObsidianJellyfinSocket {
  private socket: WebSocket | null = null;
  private keepAliveTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private attempts = 0;
  private stopped = false;
  private currentUrl: string | null = null;
  private readonly listeners = new Set<SocketEventHandler>();

  subscribe(handler: SocketEventHandler): () => void {
    this.listeners.add(handler);

    return () => {
      this.listeners.delete(handler);
    };
  }

  connect(serverUrl: string, accessToken: string, deviceId: string): void {
    if (typeof window === 'undefined' || !serverUrl || !accessToken || !deviceId) {
      return;
    }

    const base = serverUrl.replace(/\/+$/, '');
    const params = new URLSearchParams({
      [AUTHORIZATION_PARAMETER]: accessToken,
      deviceId
    });
    const wsUrl = `${base}/socket?${params.toString()}`
      .replace(/^https:/i, 'wss:')
      .replace(/^http:/i, 'ws:');

    if (
      this.currentUrl === wsUrl &&
      (this.socket?.readyState === WebSocket.OPEN ||
        this.socket?.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.disconnect();
    this.stopped = false;
    this.currentUrl = wsUrl;
    this.openSocket(wsUrl);
  }

  private openSocket(wsUrl: string): void {
    if (this.stopped || typeof WebSocket === 'undefined') {
      return;
    }

    try {
      const ws = new WebSocket(wsUrl);
      this.socket = ws;

      ws.addEventListener('open', () => {
        if (this.socket !== ws || this.stopped) {
          return;
        }
        this.attempts = 0;
        this.send('SessionsStart', '0,1500');
      });

      ws.addEventListener('message', (event) => {
        if (this.socket !== ws || this.stopped) {
          return;
        }
        if (typeof event.data !== 'string') {
          return;
        }

        let parsed: JellyfinSocketMessage;
        try {
          parsed = JSON.parse(event.data) as JellyfinSocketMessage;
        } catch {
          // Ignore malformed frames cleanly.
          return;
        }

        if (parsed.MessageType === 'ForceKeepAlive') {
          const timeoutSeconds =
            typeof parsed.Data === 'number' && parsed.Data > 2 ? parsed.Data : 30;
          this.resetKeepAlive(Math.max(5000, Math.round((timeoutSeconds * 1000) / 2)));
          this.send('KeepAlive');
          return;
        }

        if (parsed.MessageType === 'KeepAlive') {
          return;
        }

        for (const listener of Array.from(this.listeners)) {
          try {
            listener(parsed);
          } catch {
            // Isolate individual subscriber failures so remaining listeners still receive events.
          }
        }
      });

      ws.addEventListener('close', () => {
        if (this.socket !== ws) {
          return;
        }
        this.clearKeepAlive();

        if (!this.stopped && this.currentUrl) {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        // Error handler delegates cleanup/backoff to close event.
      });
    } catch {
      this.scheduleReconnect();
    }
  }

  private resetKeepAlive(intervalMs: number): void {
    this.clearKeepAlive();
    this.keepAliveTimer = window.setInterval(() => {
      this.send('KeepAlive');
    }, intervalMs);
  }

  private clearKeepAlive(): void {
    if (this.keepAliveTimer !== null) {
      window.clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || !this.currentUrl) {
      return;
    }

    const delayMs = Math.min(30_000, 1500 * 2 ** Math.min(this.attempts, 4));
    this.attempts += 1;

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;

      if (!this.stopped && this.currentUrl) {
        this.openSocket(this.currentUrl);
      }
    }, delayMs);
  }

  send(messageType: string, data?: unknown): void {
    if (this.socket?.readyState !== WebSocket.OPEN) {
      return;
    }

    this.socket.send(
      JSON.stringify(
        data === undefined
          ? { MessageType: messageType }
          : { MessageType: messageType, Data: data }
      )
    );
  }

  disconnect(): void {
    this.stopped = true;
    this.clearKeepAlive();

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // Ignore close errors.
      }
      this.socket = null;
    }

    this.currentUrl = null;
  }
}

export const obsidianSocket = new ObsidianJellyfinSocket();
