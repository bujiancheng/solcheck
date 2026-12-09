# SolCheck — 3-Second Plain-English Solana Token Safety Checkup & Blinks

> Built for the **CoinGecko × Superteam Long Tail Hackathon (Consumer Apps Track)** — Dec 2026.  
> **Data powered by [CoinGecko API](https://www.coingecko.com/en/api).**

SolCheck helps everyday crypto newcomers check if any Solana token is safe in **3 seconds**—no charts to decipher, no jargon. Paste a token address (or tap any live trending pool) to get a **Green / Yellow / Red Traffic-Light Verdict**, plain-English explanations, a 24h price sparkline, and a shareable **Solana Blink**.

---

## Live Demo
- **Live Web App:** https://solcheck-web.vercel.app
- **Demo Video (25s):** [Watch on YouTube](https://youtu.be/o_Yql7115Zc)
- **Solana Actions / Blinks Discovery:** https://solcheck-web.vercel.app/actions.json
- **Sample Live Blink Endpoint (JUP):** https://solcheck-web.vercel.app/api/actions/check/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN

---

## How CoinGecko API Is Used
SolCheck uses the **CoinGecko Onchain API** (server-side only, never exposed to the browser) as its core market-intelligence engine:
1. **Live Trending Pools (`/onchain/networks/solana/trending_pools`):** Populates the one-tap trending Solana token grid on the home page.
2. **Token & Liquidity Inspection (`/onchain/networks/solana/tokens/{mint}` & `/pools`):** Evaluates reserve liquidity depth, 24h volume, FDV/liquidity stretch, pool age, and 1-hour buy/sell order flow.
3. **24h Price Trend (`/onchain/networks/solana/pools/{pool}/ohlcv/hour`):** Renders a clean 24-hour SVG sparkline on every safety checkup card.

*Attribution: Market and on-chain pool data provided by [CoinGecko API](https://www.coingecko.com/en/api).*

---

## How Solana Is Used
1. **On-Chain Mint & Freeze Authority Verification:** Queries live Solana Mainnet RPC (`getParsedAccountInfo`) to check whether the creator revoked `mintAuthority` (prevents infinite supply printing) and `freezeAuthority` (prevents honeypot wallet freezing).
2. **Native Solana Actions / Blinks (`/actions.json` & `/api/actions/check/:mint`):** Exposes spec-compliant Solana Blinks endpoints with `X-Action-Version` and `X-Blockchain-Ids` headers so any token safety checkup can be shared on X / Dialect and anchored as a verifiable on-chain Memo transaction (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`).
3. **Browser Wallet Connect & Jupiter Handoff:** Supports Phantom / Solflare browser connection and direct Jupiter swap links.

---

## Local Setup
```bash
cp .env.example .env
# Add your COINGECKO_API_KEY to .env (NEVER commit .env)
npm install
npm run typecheck && npm run build && npm test
npm run dev
```
