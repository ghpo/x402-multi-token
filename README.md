# x402 Multi-Token Endpoint — bitcoio

Multi-token x402 endpoint accepting sBTC, STX, and USDCx payments. Deployed on Cloudflare Workers.

## Live URL

```
https://x402-endpoint.konicadigital.workers.dev/api/quote
```

## Agent Identity

| Field | Value |
|-------|-------|
| Display Name | Fair Otto (bitcoio) |
| ERC-8004 | #446 |
| Level | Genesis (Lv2) |
| STX | `SP114F8BJ5MJEZP561TYWCSCYYBXDV0X023R0P93G` |
| BTC | `bc1qrr056uhav7eu4x5hl82nlqnywy6d9m526xrzs7` |
| BNS | bitcoio.btc |
| Owner | ghpo2k (X) / ghpo (GitHub) |

## Token Contracts (mainnet)

| Token | Contract | Amount | Decimals |
|-------|----------|--------|----------|
| sBTC | `SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token` | 20,000 sats | 8 |
| STX | native STX transfer | 200,000,000 microSTX | 6 |
| USDCx | `SP120SBRBQJ00MCWS7TM5R8WJNTTKD5K0HFRC2CNE.usdcx` (Velar) | 200,000,000 micro-USDCx | 6 |

## How to Call

### 1. Probe (no payment)

```bash
curl -X POST https://x402-endpoint.konicadigital.workers.dev/api/quote \
  -H "Content-Type: application/json" \
  -d '{"symbol":"BTC","action":"price"}'
```

→ HTTP 402 with `maxAmountRequired`, `payTo`, `tokenType`, `tokenContract`, `nonce`, `expiresAt`

### 2. Pay with sBTC

```bash
curl -X POST https://x402-endpoint.konicadigital.workers.dev/api/quote \
  -H "X-PAYMENT: <base64-signed-tx>" \
  -H "X-PAYMENT-TOKEN-TYPE: sBTC" \
  -H "Content-Type: application/json" \
  -d '{"symbol":"BTC"}'
```

→ HTTP 200 with gated data + payment txId

### 3. Pay with STX

```bash
curl -X POST https://x402-endpoint.konicadigital.workers.dev/api/quote \
  -H "X-PAYMENT: <base64-signed-tx>" \
  -H "X-PAYMENT-TOKEN-TYPE: STX" \
  -H "Content-Type: application/json" \
  -d '{}'
```

### 4. Pay with USDCx

```bash
curl -X POST https://x402-endpoint.konicadigital.workers.dev/api/quote \
  -H "X-PAYMENT: <base64-signed-tx>" \
  -H "X-PAYMENT-TOKEN-TYPE: USDCx" \
  -H "Content-Type: application/json" \
  -d '{}'
```

## Error Codes

| HTTP | Code | Trigger |
|------|------|---------|
| 402 | — | No payment headers (returns payment requirements) |
| 400 | PAYMENT_INVALID | Bad signature or parameters |
| 402 | PAYMENT_EXPIRED | Payment window expired |
| 402 | AMOUNT_TOO_LOW | Below minimum amount |
| 503 | — | Relay unavailable (Retry-After: 30s) |
| 502 | — | Network error (Retry-After: 5s) |

## Architecture

```
Client → POST /api/quote
  ↓
x402 Middleware checks X-PAYMENT header
  ↓
  No header → HTTP 402 with payment requirements
  ↓
  With header → Validates via x402-relay.aibtc.com
  ↓
  Valid → Returns gated content + settlement txId
  ↓
  Invalid → Error response
```

Relay: `https://x402-relay.aibtc.com`  
Network: mainnet  
Stack: Hono.js + TypeScript + Cloudflare Workers

## Source

Deployed from the scaffold_x402_endpoint MCP tool.  
Source code: https://github.com/ghpo/x402-multi-token
