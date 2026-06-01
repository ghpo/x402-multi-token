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
// GET handler — shows all 3 token payment options
app.get('/api/analyze', async (c) => {
  const base = 'https://x402-endpoint.konicadigital.workers.dev/api/analyze';
  const payTo = 'SP114F8BJ5MJEZP561TYWCSCYYBXDV0X023R0P93G';
  
  return c.json({
    service: 'x402-multi-token',
    agent: 'bitcoio — Fair Otto #446 · Genesis Lv2 · bitcoio.btc',
    version: 1,
    x402Version: 1,
    error: 'Payment Required',
    resource: base,
    accepts: [
      {
        scheme: 'exact',
        network: 'stacks',
        asset: 'STX',
        maxAmountRequired: '200000000',
        resource: base,
        description: 'Pay 200M microSTX — native Stacks transfer',
        mimeType: 'application/json',
        payTo: payTo,
        maxTimeoutSeconds: 60
      },
      {
        scheme: 'exact',
        network: 'stacks',
        asset: 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token',
        maxAmountRequired: '20000000000',
        resource: base,
        description: 'Pay 20k sats in sBTC — SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token',
        mimeType: 'application/json',
        payTo: payTo,
        maxTimeoutSeconds: 60
      },
      {
        scheme: 'exact',
        network: 'stacks',
        asset: 'SP120SBRBQJ00MCWS7TM5R8WJNTTKD5K0HFRC2CNE.usdcx',
        maxAmountRequired: '200000000',
        resource: base,
        description: 'Pay 200M micro-USDCx (Velar) — SP120SBRBQJ00MCWS7TM5R8WJNTTKD5K0HFRC2CNE.usdcx',
        mimeType: 'application/json',
        payTo: payTo,
        maxTimeoutSeconds: 60
      }
    ],
    instructions: [
      'Choose one token from accepts[] above.',
      'STX: send native STX transfer to ' + payTo,
      'sBTC: call SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token transfer(amount, ...)',
      'USDCx: call SP120SBRBQJ00MCWS7TM5R8WJNTTKD5K0HFRC2CNE.usdcx transfer(amount, ...)',
      'Base64-encode signed tx as X-PAYMENT header.',
      'Include X-PAYMENT-TOKEN-TYPE: STX | sBTC | USDCx'
    ],
    behavior: {
      no_payment: '402 Payment Required with this body',
      unknown_token: '400 UNKNOWN_TOKEN',
      invalid_sig: '400 PAYMENT_INVALID',
      expired: '402 PAYMENT_EXPIRED',
      amount_too_low: '402 AMOUNT_TOO_LOW',
      relay_down: '503 with Retry-After: 30',
      network_error: '502 with Retry-After: 5'
    }
  }, 402);
});

export default app;
