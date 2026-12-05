import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianJellyfinSocket } from '../socket';

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  private listeners = new Map<string, Array<(ev: unknown) => void>>();

  constructor(public readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, cb: (ev: unknown) => void): void {
    const existing = this.listeners.get(type) ?? [];
    existing.push(cb);
    this.listeners.set(type, existing);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }

  emitOpen(): void {
    this.readyState = FakeWebSocket.OPEN;
    for (const cb of this.listeners.get('open') ?? []) cb({});
  }

  emitMessage(payload: unknown): void {
    for (const cb of this.listeners.get('message') ?? []) {
      cb({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) });
    }
  }

  emitClose(): void {
    this.readyState = FakeWebSocket.CLOSED;
    for (const cb of this.listeners.get('close') ?? []) cb({});
  }
}

describe('ObsidianJellyfinSocket (BH-19)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('ignores delayed close/message events from a superseded socket and avoids duplicating connecting sockets', () => {
    const socket = new ObsidianJellyfinSocket();
    const received: string[] = [];
    const unsubscribe = socket.subscribe((msg) => received.push(msg.MessageType));

    socket.connect('https://srv-a.test', 'tok-a', 'dev-1');
    expect(FakeWebSocket.instances).toHaveLength(1);
    const wsA = FakeWebSocket.instances[0]!;

    // Calling connect again while CONNECTING should reuse wsA instead of tearing it down
    socket.connect('https://srv-a.test', 'tok-a', 'dev-1');
    expect(FakeWebSocket.instances).toHaveLength(1);

    // Switching server/token creates wsB and supersedes wsA
    socket.connect('https://srv-b.test', 'tok-b', 'dev-1');
    expect(FakeWebSocket.instances).toHaveLength(2);
    const wsB = FakeWebSocket.instances[1]!;

    wsB.emitOpen();
    wsB.emitMessage({ MessageType: 'ForceKeepAlive', Data: 10 });

    // Delayed events fired by stale wsA must not leak messages, clear wsB's keepalive, or trigger reconnect
    wsA.emitMessage({ MessageType: 'UserDataChanged', Data: { stale: true } });
    wsA.emitClose();

    expect(received).toEqual([]);
    vi.advanceTimersByTime(6000);
    expect(wsB.sent.filter((frame) => frame.includes('KeepAlive')).length).toBeGreaterThanOrEqual(2);
    expect(FakeWebSocket.instances).toHaveLength(2);

    unsubscribe();
    socket.disconnect();
  });

  it('BH-82: isolates throwing and self-unsubscribing subscribers so subsequent listeners still receive events', () => {
    const socket = new ObsidianJellyfinSocket();
    const receivedSecond: string[] = [];

    let unsubSelf: () => void = () => {};
    unsubSelf = socket.subscribe(() => {
      unsubSelf();
      throw new Error('subscriber crash');
    });
    const unsubSecond = socket.subscribe((msg) => {
      receivedSecond.push(msg.MessageType);
    });

    socket.connect('https://srv-iso.test', 'tok-iso', 'dev-iso');
    const ws = FakeWebSocket.instances[0]!;
    ws.emitOpen();
    ws.emitMessage({ MessageType: 'LibraryChanged' });
    ws.emitMessage({ MessageType: 'UserDataChanged' });

    expect(receivedSecond).toEqual(['LibraryChanged', 'UserDataChanged']);

    unsubSecond();
    socket.disconnect();
  });
});
