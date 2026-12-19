import { Hono } from 'hono';
import type { MarketSnapshot, RiskBriefResponse } from '../shared/types';
import {
  assertAllowedOutboundUrl,
  buildCorsHeaders,
  securityHeaders,
} from './security';
import {
  fetchAccountBalances,
  fetchMarketSnapshot,
  getManifest,
  prepareContractTx,
  runLiveAttackSimulation,
  submitSignedXdr,
  type PrepareTxPayload,
} from './stellar';

interface Env {
  ASSETS?: { fetch: (req: Request) => Promise<Response> };
  NULL_AI_GATEWAY?: { fetch: (req: Request | string, init?: RequestInit) => Promise<Response> };
  STELLAR_RPC_URL?: string;
  STELLAR_HORIZON_URL?: string;
  STELLAR_NETWORK_PASSPHRASE?: string;
  NULL_AI_GATEWAY_URL?: string;
  GATEWAY_TOKEN?: string;
}

const app = new Hono<{ Bindings: Env }>();

const DEFAULT_RPC = 'https://soroban-testnet.stellar.org';
const DEFAULT_HORIZON = 'https://horizon-testnet.stellar.org';
const DEFAULT_PASSPHRASE = 'Test SDF Network ; September 2015';
const DEFAULT_GATEWAY = 'https://null-ai-gateway.admin-null0.workers.dev';

app.use('*', async (c, next) => {
  const origin = c.req.header('origin') ?? null;
  const cors = buildCorsHeaders(origin, c.req.url);
  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...securityHeaders(), ...cors } });
  }
  await next();
  for (const [k, v] of Object.entries({ ...securityHeaders(), ...cors })) {
    c.header(k, v);
  }
});

app.get('/api/health', async (c) => {
  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const manifest = getManifest();
  let latestLedger = 0;
  let protocolVersion = 30;
  try {
    assertAllowedOutboundUrl(rpcUrl);
    const rpcRes = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestLedger' }),
    });
    if (rpcRes.ok) {
      const payload = (await rpcRes.json()) as {
        result?: { sequence?: number; protocolVersion?: number };
      };
      latestLedger = payload.result?.sequence ?? 0;
      protocolVersion = payload.result?.protocolVersion ?? 30;
    }
  } catch {
    latestLedger = 0;
  }

  return c.json({
    ok: true,
    service: 'tidemark',
    network: 'testnet',
    protocolVersion,
    latestLedger,
    contractsDeployed: Boolean(manifest.contracts.repoMarket && manifest.contracts.oracleGuard),
    contracts: manifest.contracts,
    aiGatewayConfigured: Boolean(c.env.GATEWAY_TOKEN),
  });
});

app.get('/api/market/state', async (c) => {
  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const passphrase = c.env.STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE;
  try {
    const state = await fetchMarketSnapshot(rpcUrl, passphrase);
    return c.json(state);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch market state';
    return c.json({ error: msg }, 502);
  }
});

app.get('/api/account/:address', async (c) => {
  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const horizonUrl = c.env.STELLAR_HORIZON_URL || DEFAULT_HORIZON;
  const passphrase = c.env.STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE;
  try {
    const balances = await fetchAccountBalances(
      rpcUrl,
      horizonUrl,
      passphrase,
      c.req.param('address'),
    );
    return c.json(balances);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid Stellar address';
    return c.json({ error: msg }, 400);
  }
});

app.post('/api/tx/prepare', async (c) => {
  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const passphrase = c.env.STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE;
  try {
    const body = (await c.req.json()) as PrepareTxPayload;
    if (!body || typeof body !== 'object' || !('action' in body)) {
      return c.json({ error: 'Malformed transaction prepare payload' }, 400);
    }
    const prepared = await prepareContractTx(rpcUrl, passphrase, body);
    return c.json(prepared);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to prepare Soroban transaction';
    return c.json({ error: msg }, 400);
  }
});

app.post('/api/tx/submit', async (c) => {
  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const passphrase = c.env.STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE;
  try {
    const body = (await c.req.json()) as { signedXdr?: string };
    if (!body || typeof body.signedXdr !== 'string' || body.signedXdr.length < 40 || body.signedXdr.length > 25_000) {
      return c.json({ error: 'signedXdr is required' }, 400);
    }
    const submitted = await submitSignedXdr(rpcUrl, passphrase, body.signedXdr);
    return c.json(submitted);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to submit signed transaction';
    return c.json({ error: msg }, 400);
  }
});

app.post('/api/attack/simulate', async (c) => {
  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const passphrase = c.env.STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE;
  try {
    const body = (await c.req.json()) as { scenario?: string };
    if (
      body.scenario !== 'spread_poison' &&
      body.scenario !== 'stale_feed' &&
      body.scenario !== 'ltv_breach'
    ) {
      return c.json({ error: 'scenario must be spread_poison, stale_feed, or ltv_breach' }, 400);
    }
    const res = await runLiveAttackSimulation(rpcUrl, passphrase, body.scenario);
    return c.json(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Attack simulation failed';
    return c.json({ error: msg }, 502);
  }
});

app.post('/api/ai/risk-brief', async (c) => {
  const token = c.env.GATEWAY_TOKEN?.trim();
  if (!token) {
    return c.json(
      { error: 'Null AI Gateway token is not configured on Worker environment (fail-closed).' },
      503,
    );
  }

  const rpcUrl = c.env.STELLAR_RPC_URL || DEFAULT_RPC;
  const passphrase = c.env.STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE;
  const gatewayBase = c.env.NULL_AI_GATEWAY_URL || DEFAULT_GATEWAY;

  let snapshot: MarketSnapshot;
  try {
    snapshot = await fetchMarketSnapshot(rpcUrl, passphrase);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to inspect live Stellar state';
    return c.json({ error: msg }, 502);
  }

  try {
    const targetUrl = `${gatewayBase.replace(/\/$/, '')}/v1/chat/completions`;
    assertAllowedOutboundUrl(targetUrl);

    const prompt = [
      'You are an institutional RWA treasury risk analyst evaluating a live Stellar Protocol 30 Soroban repo market.',
      'Return strict JSON with keys: headline (string <= 90 chars), stance ("CLEAR"|"CAUTION"|"HALT"), confidence (string like "94%"), bullets (array of 3 concise factual strings <= 110 chars each), recommendedAction (string <= 110 chars).',
      `Live Ledger: ${snapshot.latestLedger} (Protocol ${snapshot.protocolVersion})`,
      `Oracle Median NAV: $${snapshot.oracle.medianUsd.toFixed(4)}, Spread: ${snapshot.oracle.spreadBps} bps (max ${snapshot.oracle.maxSpreadBps} bps), Healthy: ${snapshot.oracle.healthy}`,
      `Pool TVL: $${snapshot.pool.totalSupplied.toFixed(2)}, Borrowed: $${snapshot.pool.totalBorrowed.toFixed(2)}, Utilization: ${snapshot.pool.utilizationPct.toFixed(1)}%, Max LTV: ${snapshot.pool.maxLtvBps / 100}%`,
      `Active Positions: ${snapshot.pool.activePositions}, Total Positions: ${snapshot.pool.totalPositions}`,
    ].join('\n');

    const aiReq = new Request(targetUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model: 'gemini:gemini-flash-lite-latest',
        temperature: 0.2,
        max_tokens: 320,
        messages: [
          {
            role: 'system',
            content: 'Respond strictly with valid raw JSON (no markdown fences).',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });
    const aiRes = c.env.NULL_AI_GATEWAY
      ? await c.env.NULL_AI_GATEWAY.fetch(aiReq)
      : await fetch(aiReq);

    if (!aiRes.ok) {
      const detail = (await aiRes.text().catch(() => '')).slice(0, 180);
      return c.json({ error: `Null AI Gateway returned HTTP ${aiRes.status}: ${detail}` }, 502);
    }

    const aiJson = (await aiRes.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = aiJson.choices?.[0]?.message?.content?.trim() ?? '';
    const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned) as {
      headline: string;
      stance: 'CLEAR' | 'CAUTION' | 'HALT';
      confidence: string;
      bullets: string[];
      recommendedAction: string;
    };

    const brief: RiskBriefResponse = {
      headline: parsed.headline,
      stance: parsed.stance,
      confidence: parsed.confidence,
      bullets: Array.isArray(parsed.bullets) ? parsed.bullets.slice(0, 3) : [],
      recommendedAction: parsed.recommendedAction,
      modelRoute: aiJson.model || 'null-ai-gateway:triage',
      generatedAt: new Date().toISOString(),
      snapshotLedger: snapshot.latestLedger,
    };
    return c.json(brief);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Risk brief generation failed';
    return c.json({ error: msg }, 502);
  }
});

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Static assets binding not mounted', 404);
});

export default app;
