import type { Response } from 'express';

export type RealtimeEventType = 'connected' | 'order:created' | 'order:updated';

export interface RealtimeOrderPayload {
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  customerId: string;
  customerName: string;
  status: string;
  fulfillmentType: string;
  totalAmount: number;
  updatedAt: string;
}

interface RealtimeClient {
  id: string;
  userId: string;
  role: 'customer' | 'vendor' | 'admin';
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
}

class RealtimeHub {
  private clients = new Map<string, RealtimeClient>();
  private clientSeq = 0;

  subscribe(params: { userId: string; role: 'customer' | 'vendor' | 'admin'; res: Response }): () => void {
    const id = `sse_${Date.now()}_${++this.clientSeq}`;
    const { res, userId, role } = params;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const sendRaw = (event: string, data: unknown) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        this.unsubscribe(id);
      }
    };

    sendRaw('connected', {
      clientId: id,
      role,
      connectedAt: new Date().toISOString(),
    });

    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        this.unsubscribe(id);
      }
    }, 25_000);

    this.clients.set(id, { id, userId, role, res, heartbeatTimer });

    return () => this.unsubscribe(id);
  }

  private unsubscribe(id: string): void {
    const client = this.clients.get(id);
    if (!client) return;
    clearInterval(client.heartbeatTimer);
    this.clients.delete(id);
  }

  private sendToClient(client: RealtimeClient, event: RealtimeEventType, payload: unknown): void {
    try {
      client.res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.unsubscribe(client.id);
    }
  }

  emitOrderEvent(
    event: 'order:created' | 'order:updated',
    payload: RealtimeOrderPayload,
    shopOwnerId?: string | null
  ): void {
    const customerTarget = payload.customerId;
    for (const client of this.clients.values()) {
      const shouldDeliver =
        client.role === 'admin' ||
        (client.role === 'customer' && client.userId === customerTarget) ||
        (client.role === 'vendor' && Boolean(shopOwnerId) && client.userId === shopOwnerId);
      if (shouldDeliver) {
        this.sendToClient(client, event, payload);
      }
    }
  }

  getConnectionCount(): number {
    return this.clients.size;
  }
}

export const realtimeHub = new RealtimeHub();
