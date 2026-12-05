import { resolveRealtimeWsUrl } from '../config/runtime';

export interface RealtimeSyncEvent {
  event: string;
  data: Record<string, unknown>;
  timestamp: string;
}

type SyncListener = (event: RealtimeSyncEvent) => void;

class RealtimeSyncClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<SyncListener>();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private activeToken: string | null = null;
  private intentionallyClosed = false;

  connect(token: string | null): void {
    if (!token) {
      this.disconnect();
      return;
    }
    if (this.activeToken === token && this.socket && this.socket.readyState <= WebSocket.OPEN) {
      return;
    }

    this.disconnect();
    this.activeToken = token;
    this.intentionallyClosed = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (!this.activeToken || this.intentionallyClosed || typeof WebSocket === 'undefined') {
      return;
    }

    try {
      const ws = new WebSocket(resolveRealtimeWsUrl(this.activeToken));
      this.socket = ws;

      ws.onopen = () => {
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
        }
        this.pingTimer = window.setInterval(() => {
          if (this.socket?.readyState === WebSocket.OPEN) {
            this.socket.send('ping');
          }
        }, 25_000);
      };

      ws.onmessage = (messageEvent) => {
        try {
          const parsed = JSON.parse(String(messageEvent.data)) as RealtimeSyncEvent;
          if (!parsed?.event || parsed.event === 'PONG') return;
          for (const listener of this.listeners) {
            listener(parsed);
          }
        } catch {
          // Ignore non-JSON keepalive frames.
        }
      };

      ws.onclose = () => {
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.socket = null;
        if (!this.intentionallyClosed && this.activeToken) {
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 4000);
        }
      };

      ws.onerror = () => {
        // Error closes the socket; reconnect timer handles recovery while polling continues.
      };
    } catch {
      if (!this.intentionallyClosed && this.activeToken) {
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 5000);
      }
    }
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.activeToken = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const realtimeSync = new RealtimeSyncClient();
