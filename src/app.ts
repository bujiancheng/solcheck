import cors from 'cors';
import express from 'express';
import {
  buildBlinkMemoTx,
  getCoinGeckoTier,
  getTrendingTokens,
  runTokenCheckup,
  runWalletXray,
  searchSolanaTokens,
} from './checkup.js';
import { INDEX_HTML } from './ui.js';

const SOLANA_MAINNET_CHAIN_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: '*',
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Encoding'],
      exposedHeaders: ['X-Action-Version', 'X-Blockchain-Ids'],
    })
  );
  app.use(express.json());

  app.use((_req, res, next) => {
    res.setHeader('X-Action-Version', '2.1.3');
    res.setHeader('X-Blockchain-Ids', SOLANA_MAINNET_CHAIN_ID);
    res.setHeader('X-Data-Provider', 'CoinGecko API');
    next();
  });

  // Serve bundled consumer web UI directly (100% reliable on Vercel Serverless + local)
  app.get(['/', '/api', '/index.html'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(INDEX_HTML);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'solcheck',
      coingeckoTier: getCoinGeckoTier(),
      attribution: 'Powered by CoinGecko API',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/trending', async (_req, res) => {
    try {
      const tokens = await getTrendingTokens();
      res.json({
        count: tokens.length,
        tokens,
        attribution: 'Powered by CoinGecko API',
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({
        error: 'Failed to load trending Solana tokens',
        detail: (err as Error).message,
      });
    }
  });

  app.get('/api/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        res.status(400).json({ error: 'Enter at least 2 characters to search.' });
        return;
      }
      const tokens = await searchSolanaTokens(q);
      res.json({ query: q, count: tokens.length, tokens, attribution: 'Powered by CoinGecko API' });
    } catch (err) {
      res.status(502).json({ error: 'Search failed', detail: (err as Error).message });
    }
  });

  app.get('/api/wallet-xray/:wallet', async (req, res) => {
    try {
      const wallet = req.params.wallet.trim();
      if (wallet.length < 32) {
        res.status(400).json({ error: 'Please enter a valid Solana wallet address.' });
        return;
      }
      const xray = await runWalletXray(wallet);
      res.json({ ...xray, attribution: 'Powered by CoinGecko API' });
    } catch (err) {
      res.status(400).json({ error: 'Wallet X-Ray failed', detail: (err as Error).message });
    }
  });

  app.get('/api/check/:mint', async (req, res) => {
    try {
      const mint = req.params.mint.trim();
      if (!mint || mint.length < 32) {
        res.status(400).json({ error: 'Please enter a valid Solana token mint address.' });
        return;
      }
      const report = await runTokenCheckup(mint);
      res.json(report);
    } catch (err) {
      res.status(502).json({
        error: 'Could not inspect this Solana token',
        detail: (err as Error).message,
      });
    }
  });

  // Official Solana Actions / Blinks discovery file
  app.get('/actions.json', (_req, res) => {
    res.json({
      rules: [
        { pathPattern: '/check/*', apiPath: '/api/actions/check/*' },
        { pathPattern: '/api/actions/check/*', apiPath: '/api/actions/check/*' },
      ],
    });
  });

  // Solana Blink GET metadata for any Solana token mint
  app.get('/api/actions/check/:mint', async (req, res) => {
    try {
      const mint = req.params.mint.trim();
      const report = await runTokenCheckup(mint);
      const badge =
        report.verdict === 'SAFE' ? '🟢 SAFE' : report.verdict === 'CAUTION' ? '🟡 CAUTION' : '🔴 DANGER';

      res.json({
        type: 'action',
        icon: 'https://assets.coingecko.com/coins/images/4128/large/solana.png',
        title: `SolCheck: ${report.symbol} — ${badge} (${report.safetyScore}/100)`,
        description: `${report.headline} Liquidity: $${Math.round(report.liquidityUsd).toLocaleString()} | 1h: ${report.priceChange1h >= 0 ? '+' : ''}${report.priceChange1h.toFixed(1)}% | Powered by CoinGecko API.`,
        label: `Verify ${report.symbol} On-Chain`,
        links: {
          actions: [
            {
              label: `Anchor ${report.symbol} Safety Receipt (Memo)`,
              href: `/api/actions/check/${encodeURIComponent(mint)}`,
            },
          ],
        },
      });
    } catch (err) {
      res.status(400).json({ message: (err as Error).message });
    }
  });

  // Solana Blink POST transaction builder
  app.post('/api/actions/check/:mint', async (req, res) => {
    try {
      const account = String(req.body?.account || '').trim();
      if (!account) {
        res.status(400).json({ message: 'Missing Solana wallet account in Blink POST body.' });
        return;
      }
      const mint = req.params.mint.trim();
      const report = await runTokenCheckup(mint);
      const txBase64 = await buildBlinkMemoTx(
        account,
        report.symbol,
        report.verdict,
        report.safetyScore
      );

      res.json({
        transaction: txBase64,
        message: `SolCheck ${report.symbol}: ${report.verdict} (${report.safetyScore}/100) anchored on Solana!`,
      });
    } catch (err) {
      res.status(400).json({ message: (err as Error).message });
    }
  });

  return app;
}

export default createApp();
