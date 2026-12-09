import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';

export type SafetyVerdict = 'SAFE' | 'CAUTION' | 'DANGER';

export interface CheckFinding {
  status: 'pass' | 'warn' | 'fail';
  title: string;
  explanation: string;
}

export interface TokenCheckup {
  mint: string;
  name: string;
  symbol: string;
  priceUsd: number;
  priceChange1h: number;
  priceChange24h: number;
  liquidityUsd: number;
  volume24hUsd: number;
  fdvUsd: number | null;
  buys1h: number;
  sells1h: number;
  poolAddress: string | null;
  dex: string | null;
  poolAgeHours: number | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  safetyScore: number;
  verdict: SafetyVerdict;
  headline: string;
  findings: CheckFinding[];
  sparkline: number[];
  attribution: string;
  checkedAt: string;
}

export interface TrendingTokenCard {
  mint: string;
  poolAddress: string;
  symbol: string;
  pairName: string;
  dex: string;
  priceUsd: number;
  priceChange1h: number;
  liquidityUsd: number;
  volume24hUsd: number;
  verdict: SafetyVerdict;
}

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const cache = new Map<string, { value: unknown; expiresAt: number }>();

function getCache<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCache(key: string, value: unknown, ttlSec = 45): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });
}

export function getCoinGeckoTier(): 'analyst-pro' | 'demo' | 'public-fallback' {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) return 'public-fallback';
  return (process.env.COINGECKO_API_TIER || 'pro').toLowerCase() === 'demo'
    ? 'demo'
    : 'analyst-pro';
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${txt.slice(0, 150)}`);
  }
  return (await res.json()) as T;
}

async function fetchCoinGeckoOnchain<T>(path: string): Promise<T> {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const tier = getCoinGeckoTier();

  if (key && tier === 'analyst-pro') {
    try {
      return await fetchJson<T>(`https://pro-api.coingecko.com/api/v3/onchain${path}`, {
        'x-cg-pro-api-key': key,
      });
    } catch {
      // Fallback gracefully to public GeckoTerminal API
    }
  } else if (key && tier === 'demo') {
    try {
      return await fetchJson<T>(`https://api.coingecko.com/api/v3/onchain${path}`, {
        'x-cg-demo-api-key': key,
      });
    } catch {
      // Fallback
    }
  }

  return fetchJson<T>(`https://api.geckoterminal.com/api/v2${path}`);
}

export function evaluateTokenSafety(input: {
  liquidityUsd: number;
  volume24hUsd: number;
  fdvUsd: number | null;
  priceChange1h: number;
  buys1h: number;
  sells1h: number;
  poolAgeHours: number | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
}): { score: number; verdict: SafetyVerdict; headline: string; findings: CheckFinding[] } {
  let score = 60;
  const findings: CheckFinding[] = [];

  // 1. On-chain Mint Authority
  if (input.mintAuthorityRevoked === true) {
    score += 12;
    findings.push({
      status: 'pass',
      title: 'Supply is locked (Mint Authority revoked)',
      explanation: 'No one can print unlimited new tokens to dilute holders.',
    });
  } else if (input.mintAuthorityRevoked === false) {
    score -= 22;
    findings.push({
      status: 'fail',
      title: 'Mint Authority is still active',
      explanation: 'The token creator still has permission to mint unlimited supply.',
    });
  }

  // 2. On-chain Freeze Authority
  if (input.freezeAuthorityRevoked === true) {
    score += 8;
    findings.push({
      status: 'pass',
      title: 'Wallet Freeze is disabled',
      explanation: 'Your tokens cannot be frozen or blocked from selling.',
    });
  } else if (input.freezeAuthorityRevoked === false) {
    score -= 20;
    findings.push({
      status: 'fail',
      title: 'Freeze Authority is still active',
      explanation: 'The issuer could freeze holder wallets and prevent selling (honeypot risk).',
    });
  }

  // 3. Liquidity depth
  if (input.liquidityUsd >= 200_000) {
    score += 14;
    findings.push({
      status: 'pass',
      title: `Healthy liquidity ($${Math.round(input.liquidityUsd).toLocaleString()})`,
      explanation: 'Deep pool reserves mean lower slippage and harder price manipulation.',
    });
  } else if (input.liquidityUsd >= 35_000) {
    score += 4;
    findings.push({
      status: 'warn',
      title: `Moderate liquidity ($${Math.round(input.liquidityUsd).toLocaleString()})`,
      explanation: 'Tradeable for small amounts, but large orders may move the price.',
    });
  } else {
    score -= 24;
    findings.push({
      status: 'fail',
      title: `Very thin liquidity ($${Math.round(input.liquidityUsd).toLocaleString()})`,
      explanation: 'Low liquidity pools suffer severe slippage and high rug-pull risk.',
    });
  }

  // 4. 1h Buy/Sell Order Flow & Crash Check
  const totalTx = input.buys1h + input.sells1h;
  if (input.priceChange1h <= -18) {
    score -= 16;
    findings.push({
      status: 'fail',
      title: `Sharp 1-hour drop (${input.priceChange1h.toFixed(1)}%)`,
      explanation: 'Heavy downward momentum right now — avoid catching a falling knife.',
    });
  } else if (totalTx >= 15) {
    const buyPct = Math.round((input.buys1h / totalTx) * 100);
    if (buyPct >= 55) {
      score += 6;
      findings.push({
        status: 'pass',
        title: `Healthy buyer demand (${buyPct}% buys in 1h)`,
        explanation: `${input.buys1h} buys vs ${input.sells1h} sells over the last hour.`,
      });
    } else if (buyPct <= 35) {
      score -= 10;
      findings.push({
        status: 'warn',
        title: `Heavy selling pressure (${100 - buyPct}% sells in 1h)`,
        explanation: `${input.sells1h} sells vs ${input.buys1h} buys over the last hour.`,
      });
    }
  }

  // 5. Pool Age
  if (input.poolAgeHours !== null) {
    if (input.poolAgeHours < 12) {
      score -= 10;
      findings.push({
        status: 'warn',
        title: `Brand-new pool (${Math.max(1, Math.round(input.poolAgeHours))}h old)`,
        explanation: 'Very fresh launches carry higher volatility and unproven track records.',
      });
    } else if (input.poolAgeHours >= 72) {
      score += 5;
      findings.push({
        status: 'pass',
        title: `Established pool (${Math.round(input.poolAgeHours / 24)} days old)`,
        explanation: 'Pool has survived initial launch volatility.',
      });
    }
  }

  // 6. FDV / Liquidity stretch
  if (input.fdvUsd && input.liquidityUsd > 0 && input.fdvUsd / input.liquidityUsd > 100) {
    score -= 12;
    findings.push({
      status: 'warn',
      title: 'Valuation stretched vs liquidity',
      explanation: 'Fully diluted valuation is over 100x the available pool liquidity.',
    });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  let verdict: SafetyVerdict = 'CAUTION';
  let headline = 'Proceed with caution — review the yellow warnings before buying.';

  if (
    finalScore >= 72 &&
    input.liquidityUsd >= 35_000 &&
    input.freezeAuthorityRevoked !== false
  ) {
    verdict = 'SAFE';
    headline = 'Looks structurally healthy — core on-chain & liquidity checks passed.';
  } else if (
    finalScore < 45 ||
    input.liquidityUsd < 15_000 ||
    input.freezeAuthorityRevoked === false
  ) {
    verdict = 'DANGER';
    headline = 'High risk detected — beginners should avoid this token.';
  }

  return { score: finalScore, verdict, headline, findings };
}

async function inspectSolanaMintAuthorities(mint: string): Promise<{
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
}> {
  try {
    const rpc = process.env.SOLANA_MAINNET_RPC || 'https://api.mainnet-beta.solana.com';
    const conn = new Connection(rpc, 'confirmed');
    const info = await conn.getParsedAccountInfo(new PublicKey(mint));
    const parsed = info.value?.data;
    if (parsed && 'parsed' in parsed) {
      const mintInfo = (parsed as { parsed?: { info?: Record<string, unknown> } }).parsed?.info;
      if (mintInfo) {
        return {
          mintAuthorityRevoked: mintInfo.mintAuthority === null,
          freezeAuthorityRevoked: mintInfo.freezeAuthority === null,
        };
      }
    }
  } catch {
    // RPC optional fallback
  }
  return { mintAuthorityRevoked: null, freezeAuthorityRevoked: null };
}

export async function getTrendingTokens(): Promise<TrendingTokenCard[]> {
  const cached = getCache<TrendingTokenCard[]>('trending');
  if (cached) return cached;

  const res = await fetchCoinGeckoOnchain<{
    data?: Array<{
      id: string;
      attributes?: {
        address?: string;
        name?: string;
        base_token_price_usd?: string | null;
        reserve_in_usd?: string | null;
        volume_usd?: { h24?: string | null };
        price_change_percentage?: { h1?: string | null };
      };
      relationships?: {
        dex?: { data?: { id?: string } };
        base_token?: { data?: { id?: string } };
      };
    }>;
  }>('/networks/solana/trending_pools?page=1');

  const seen = new Set<string>();
  const cards: TrendingTokenCard[] = [];

  for (const p of res.data || []) {
    const mint = (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, '');
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);

    const pairName = p.attributes?.name || 'TOKEN / SOL';
    const symbol = pairName.split('/')[0].trim();
    const liquidityUsd = Number(p.attributes?.reserve_in_usd || 0) || 0;
    const priceChange1h = Number(p.attributes?.price_change_percentage?.h1 || 0) || 0;

    let verdict: SafetyVerdict = 'CAUTION';
    if (liquidityUsd >= 100_000 && priceChange1h > -15) verdict = 'SAFE';
    else if (liquidityUsd < 15_000 || priceChange1h <= -20) verdict = 'DANGER';

    cards.push({
      mint,
      poolAddress: p.attributes?.address || p.id.replace(/^solana_/, ''),
      symbol,
      pairName,
      dex: p.relationships?.dex?.data?.id || 'solana',
      priceUsd: Number(p.attributes?.base_token_price_usd || 0) || 0,
      priceChange1h,
      liquidityUsd,
      volume24hUsd: Number(p.attributes?.volume_usd?.h24 || 0) || 0,
      verdict,
    });
    if (cards.length >= 12) break;
  }

  setCache('trending', cards, 45);
  return cards;
}

export async function runTokenCheckup(mint: string): Promise<TokenCheckup> {
  const cleanMint = mint.trim();
  const cached = getCache<TokenCheckup>(`check:${cleanMint}`);
  if (cached) return cached;

  const [tokenRes, poolsRes, authorities] = await Promise.all([
    fetchCoinGeckoOnchain<{
      data?: {
        attributes?: {
          name?: string;
          symbol?: string;
          price_usd?: string | null;
          fdv_usd?: string | null;
          volume_usd?: { h24?: string | null };
        };
      };
    }>(`/networks/solana/tokens/${encodeURIComponent(cleanMint)}`),
    fetchCoinGeckoOnchain<{
      data?: Array<{
        id: string;
        attributes?: {
          address?: string;
          reserve_in_usd?: string | null;
          volume_usd?: { h24?: string | null };
          pool_created_at?: string | null;
          price_change_percentage?: { h1?: string | null; h24?: string | null };
          transactions?: { h1?: { buys?: number; sells?: number } };
        };
        relationships?: { dex?: { data?: { id?: string } } };
      }>;
    }>(`/networks/solana/tokens/${encodeURIComponent(cleanMint)}/pools?page=1`).catch(() => ({
      data: [],
    })),
    inspectSolanaMintAuthorities(cleanMint),
  ]);

  const attr = tokenRes.data?.attributes || {};
  const topPool = (poolsRes.data || [])[0];
  const poolAddr = topPool?.attributes?.address || topPool?.id?.replace(/^solana_/, '') || null;

  const liquidityUsd = Number(topPool?.attributes?.reserve_in_usd || 0) || 0;
  const volume24hUsd =
    Number(topPool?.attributes?.volume_usd?.h24 || attr.volume_usd?.h24 || 0) || 0;
  const priceUsd = Number(attr.price_usd || 0) || 0;
  const fdvUsd = attr.fdv_usd ? Number(attr.fdv_usd) : null;
  const priceChange1h = Number(topPool?.attributes?.price_change_percentage?.h1 || 0) || 0;
  const priceChange24h = Number(topPool?.attributes?.price_change_percentage?.h24 || 0) || 0;
  const buys1h = topPool?.attributes?.transactions?.h1?.buys ?? 0;
  const sells1h = topPool?.attributes?.transactions?.h1?.sells ?? 0;

  let poolAgeHours: number | null = null;
  if (topPool?.attributes?.pool_created_at) {
    const ms = Date.parse(topPool.attributes.pool_created_at);
    if (!Number.isNaN(ms)) {
      poolAgeHours = Math.max(0, (Date.now() - ms) / (1000 * 60 * 60));
    }
  }

  let sparkline: number[] = [];
  if (poolAddr) {
    const ohlcv = await fetchCoinGeckoOnchain<{
      data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
    }>(`/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/hour?aggregate=1&limit=24`).catch(
      () => ({ data: undefined })
    );
    sparkline = (ohlcv.data?.attributes?.ohlcv_list || [])
      .map((row) => ({ ts: row[0], close: Number(row[4]) }))
      .filter((r) => Number.isFinite(r.close) && r.close > 0)
      .sort((a, b) => a.ts - b.ts)
      .map((r) => r.close);
  }

  const evalRes = evaluateTokenSafety({
    liquidityUsd,
    volume24hUsd,
    fdvUsd,
    priceChange1h,
    buys1h,
    sells1h,
    poolAgeHours,
    mintAuthorityRevoked: authorities.mintAuthorityRevoked,
    freezeAuthorityRevoked: authorities.freezeAuthorityRevoked,
  });

  const result: TokenCheckup = {
    mint: cleanMint,
    name: attr.name || 'Solana Token',
    symbol: attr.symbol || 'UNKNOWN',
    priceUsd,
    priceChange1h,
    priceChange24h,
    liquidityUsd,
    volume24hUsd,
    fdvUsd,
    buys1h,
    sells1h,
    poolAddress: poolAddr,
    dex: topPool?.relationships?.dex?.data?.id || null,
    poolAgeHours: poolAgeHours !== null ? Number(poolAgeHours.toFixed(1)) : null,
    mintAuthorityRevoked: authorities.mintAuthorityRevoked,
    freezeAuthorityRevoked: authorities.freezeAuthorityRevoked,
    safetyScore: evalRes.score,
    verdict: evalRes.verdict,
    headline: evalRes.headline,
    findings: evalRes.findings,
    sparkline,
    attribution: 'Powered by CoinGecko API',
    checkedAt: new Date().toISOString(),
  };

  setCache(`check:${cleanMint}`, result, 45);
  return result;
}

export async function buildBlinkMemoTx(
  account: string,
  symbol: string,
  verdict: SafetyVerdict,
  score: number
): Promise<string> {
  const rpc = process.env.SOLANA_MAINNET_RPC || 'https://api.mainnet-beta.solana.com';
  const conn = new Connection(rpc, 'confirmed');
  const payer = new PublicKey(account);
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');

  const memo = `SolCheck|${symbol}|verdict=${verdict}|score=${score}/100|ts=${Math.floor(Date.now() / 1000)}`;
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(
    new TransactionInstruction({
      keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
      programId: MEMO_PROGRAM_ID,
      data: Buffer.from(memo, 'utf-8'),
    })
  );

  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
}

export async function searchSolanaTokens(query: string): Promise<TrendingTokenCard[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = getCache<TrendingTokenCard[]>(cacheKey);
  if (cached) return cached;

  const res = await fetchCoinGeckoOnchain<{
    data?: Array<{
      id: string;
      attributes?: {
        address?: string;
        name?: string;
        base_token_price_usd?: string | null;
        reserve_in_usd?: string | null;
        volume_usd?: { h24?: string | null };
        price_change_percentage?: { h1?: string | null };
      };
      relationships?: {
        dex?: { data?: { id?: string } };
        base_token?: { data?: { id?: string } };
      };
    }>;
  }>(`/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`);

  const seen = new Set<string>();
  const out: TrendingTokenCard[] = [];
  for (const p of res.data || []) {
    const mint = (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, '');
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);
    const pairName = p.attributes?.name || 'TOKEN / SOL';
    const symbol = pairName.split('/')[0].trim();
    const liquidityUsd = Number(p.attributes?.reserve_in_usd || 0) || 0;
    const priceChange1h = Number(p.attributes?.price_change_percentage?.h1 || 0) || 0;
    let verdict: SafetyVerdict = 'CAUTION';
    if (liquidityUsd >= 100_000 && priceChange1h > -15) verdict = 'SAFE';
    else if (liquidityUsd < 15_000 || priceChange1h <= -20) verdict = 'DANGER';

    out.push({
      mint,
      poolAddress: p.attributes?.address || p.id.replace(/^solana_/, ''),
      symbol,
      pairName,
      dex: p.relationships?.dex?.data?.id || 'solana',
      priceUsd: Number(p.attributes?.base_token_price_usd || 0) || 0,
      priceChange1h,
      liquidityUsd,
      volume24hUsd: Number(p.attributes?.volume_usd?.h24 || 0) || 0,
      verdict,
    });
    if (out.length >= 8) break;
  }

  setCache(cacheKey, out, 45);
  return out;
}

export async function runWalletXray(walletAddress: string): Promise<{
  wallet: string;
  solBalance: number;
  totalUsd: number;
  healthGrade: 'A' | 'B' | 'C';
  summary: string;
  tokens: Array<{
    mint: string;
    amount: number;
    priceUsd: number | null;
    valueUsd: number | null;
    status: 'priced' | 'unpriced_risk';
  }>;
}> {
  const rpc = process.env.SOLANA_MAINNET_RPC || 'https://api.mainnet-beta.solana.com';
  const conn = new Connection(rpc, 'confirmed');
  const owner = new PublicKey(walletAddress.trim());
  const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
  const WSOL = 'So11111111111111111111111111111111111111112';

  const [lamports, accounts] = await Promise.all([
    conn.getBalance(owner),
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM }),
  ]);

  const rawHoldings: Array<{ mint: string; amount: number }> = [];
  for (const item of accounts.value) {
    const info = item.account.data.parsed?.info;
    if (!info) continue;
    const amt = Number(info.tokenAmount?.uiAmount || 0);
    const dec = Number(info.tokenAmount?.decimals || 0);
    if (amt > 0 && dec > 0 && info.mint) {
      rawHoldings.push({ mint: String(info.mint), amount: amt });
    }
  }

  const mintsToPrice = [WSOL, ...rawHoldings.slice(0, 25).map((h) => h.mint)];
  const priceRes = await fetchCoinGeckoOnchain<{
    data?: { attributes?: { token_prices?: Record<string, string | null> } };
  }>(`/simple/networks/solana/token_price/${encodeURIComponent(mintsToPrice.join(','))}`).catch(
    () => ({ data: undefined })
  );
  const priceMap = priceRes.data?.attributes?.token_prices || {};
  const solPrice = Number(priceMap[WSOL] || 0) || 0;
  const solBalance = Number((lamports / 1e9).toFixed(4));

  let unpricedCount = 0;
  const tokens = rawHoldings.slice(0, 20).map((h) => {
    const p = Number(priceMap[h.mint] || 0);
    if (!Number.isFinite(p) || p <= 0) {
      unpricedCount += 1;
      return {
        mint: h.mint,
        amount: Number(h.amount.toFixed(4)),
        priceUsd: null,
        valueUsd: null,
        status: 'unpriced_risk' as const,
      };
    }
    return {
      mint: h.mint,
      amount: Number(h.amount.toFixed(4)),
      priceUsd: p,
      valueUsd: Number((h.amount * p).toFixed(2)),
      status: 'priced' as const,
    };
  });

  tokens.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const totalUsd = Number(
    (solBalance * solPrice + tokens.reduce((acc, t) => acc + (t.valueUsd ?? 0), 0)).toFixed(2)
  );

  let healthGrade: 'A' | 'B' | 'C' = 'A';
  let summary = 'Clean wallet — all active SPL tokens have live CoinGecko market pricing.';
  if (unpricedCount >= 3) {
    healthGrade = 'C';
    summary = `Found ${unpricedCount} unpriced / illiquid SPL tokens — click any token below to inspect for rug risk.`;
  } else if (unpricedCount >= 1) {
    healthGrade = 'B';
    summary = `Mostly healthy, with ${unpricedCount} unpriced long-tail token(s) worth reviewing.`;
  }

  return {
    wallet: walletAddress.trim(),
    solBalance,
    totalUsd,
    healthGrade,
    summary,
    tokens,
  };
}
