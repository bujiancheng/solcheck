import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { evaluateTokenSafety } from '../src/checkup.js';

test('evaluateTokenSafety returns SAFE for locked, deep-liquidity established token', () => {
  const res = evaluateTokenSafety({
    liquidityUsd: 450_000,
    volume24hUsd: 900_000,
    fdvUsd: 12_000_000,
    priceChange1h: 3.2,
    buys1h: 80,
    sells1h: 35,
    poolAgeHours: 240,
    mintAuthorityRevoked: true,
    freezeAuthorityRevoked: true,
  });
  assert.equal(res.verdict, 'SAFE');
  assert.ok(res.score >= 80);
});

test('evaluateTokenSafety returns DANGER for active freeze authority & thin liquidity', () => {
  const res = evaluateTokenSafety({
    liquidityUsd: 6_000,
    volume24hUsd: 15_000,
    fdvUsd: 3_000_000,
    priceChange1h: -34,
    buys1h: 5,
    sells1h: 40,
    poolAgeHours: 2,
    mintAuthorityRevoked: false,
    freezeAuthorityRevoked: false,
  });
  assert.equal(res.verdict, 'DANGER');
  assert.ok(res.score < 30);
});

test('live smoke test: /api/health, /actions.json, and /api/trending work end-to-end', async () => {
  const app = createApp();
  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const h = await fetch(`${base}/api/health`);
    assert.equal(h.status, 200);
    const actions = await fetch(`${base}/actions.json`);
    assert.equal(actions.status, 200);
    const trending = await fetch(`${base}/api/trending`);
    assert.equal(trending.status, 200);
    const data = (await trending.json()) as { count: number };
    assert.ok(data.count > 0);
  } finally {
    server.close();
  }
});
