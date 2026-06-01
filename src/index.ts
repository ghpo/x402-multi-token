// BigInt.toJSON polyfill for JSON.stringify compatibility
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { x402Middleware } from './x402-middleware';
import type { TokenType } from './x402-middleware';
import type { X402Context } from './x402-middleware';

type Env = {
  RECIPIENT_ADDRESS: string;
  NETWORK: string;
  RELAY_URL: string;
};

type Variables = {
  x402?: X402Context;
};

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// CORS middleware with x402 headers
app.use('*', cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['X-PAYMENT', 'X-PAYMENT-TOKEN-TYPE', 'Authorization', 'Content-Type'],
  exposeHeaders: ['X-PAYMENT-RESPONSE', 'X-PAYER-ADDRESS'],
}));

// Startup validation - fail fast if required secrets are missing
app.use('*', async (c, next) => {
  // Skip validation for health check
  if (c.req.path === '/health') {
    return next();
  }

  const missingSecrets: string[] = [];

  if (!c.env.RECIPIENT_ADDRESS) {
    missingSecrets.push('RECIPIENT_ADDRESS');
  }

  if (missingSecrets.length > 0) {
    return c.json({
      error: 'Server configuration error',
      message: `Missing required secrets: ${missingSecrets.join(', ')}`,
      hint: missingSecrets.map(s => `Run: wrangler secret put ${s}`).join(' && '),
    }, 503);
  }

  await next();
});

// Service info at root (free)
app.get('/', (c) => {
  return c.json({
    service: 'x402-api',
    version: '1.0.0',
    health: '/health',
    payment: {
      tokens: ['STX', 'sBTC', 'USDCx'],
      header: 'X-PAYMENT',
      tokenTypeHeader: 'X-PAYMENT-TOKEN-TYPE',
    },
  });
});

// Health check (free)
app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    network: c.env.NETWORK || 'testnet',
  });
});

// Quote endpoint - accepts all tokens
// Multi-token endpoint — POST (with payment)
app.post('/api/analyze', async (c, next) => {
  // Token type from header, default sBTC
  const tokenType = (c.req.header('X-PAYMENT-TOKEN-TYPE') || 'sBTC') as string;
  const amounts: Record<string, string> = { sBTC: '20000000000', STX: '200000000', USDCx: '200000000' };
  const middleware = x402Middleware({ amount: amounts[tokenType] || '20000000000', tokenType: tokenType as TokenType });
  return middleware(c, next);
},
async (c) => {
  const payment = c.get('x402');
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  return c.json({
    success: true,
    data: { received: body, processedAt: new Date().toISOString() },
    payment: { txId: payment?.settleResult?.txId, sender: payment?.payerAddress },
  });
});

// Multi-token endpoint — GET (direct browser access, shows payment options)
app.get('/api/analyze', x402Middleware({ amount: '200000000', tokenType: 'STX' }), async (c) => {
  return c.json({
    service: 'x402-multi-token',
    agent: 'bitcoio #446',
    payment: { tokens: ['sBTC', 'STX', 'USDCx'] },
    hint: 'Use POST with X-PAYMENT header to pay'
  });
});

export default app;
