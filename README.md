# SolCheck — 3-Second Plain-English Solana Token Safety Checkup, Wallet X-Ray & Blinks

> Built for the **CoinGecko × Superteam Long Tail Hackathon (Consumer Apps Track)** — Dec 2026.  
> **Data powered by [CoinGecko API](https://www.coingecko.com/en/api).**

SolCheck helps everyday crypto newcomers check if any Solana token is safe in **3 seconds**—no charts to decipher, no jargon, and no 44-character contract addresses required. Search by token name/symbol (e.g. `JUP`, `BONK`, `WIF`), scan an entire Solana wallet with **Wallet X-Ray**, download a shareable **PNG Safety Card**, or share a live **Solana Blink**.

---

## Live Demo & Media
- **Live Web App:** https://solcheck-web.vercel.app
- **Demo Video (25s narrated & captioned):** [Watch on YouTube](https://youtu.be/wjoZqF0H4IY)
- **Solana Actions / Blinks Discovery:** https://solcheck-web.vercel.app/actions.json
- **Sample Live Blink Endpoint (JUP):** https://solcheck-web.vercel.app/api/actions/check/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN

### Screenshot
![SolCheck Plain-English Safety Report](docs/screenshots/01-checkup-report.png)

---

## Key Features (v1.2.0)
- **Search by Name or Mint Address:** Beginners can type `bonk`, `jup`, or `wif` to search live Solana pools via CoinGecko API—or paste any SPL mint address directly.
- **Traffic-Light Safety Verdict (`🟢 SAFE` / `🟡 CAUTION` / `🔴 DANGER`):** Scores every token 0–100 with plain-English bullets explaining Mint Authority, Freeze Authority, liquidity depth, pool age, FDV/liquidity stretch, and 1h buy/sell order flow.
- **Wallet X-Ray Scanner:** Paste any Solana wallet address (or connect Phantom/Solflare) to scan all SPL tokens, value them with live CoinGecko prices, assign an `A / B / C` wallet health grade, and click any token for a deep safety check.
- **1-Click Shareable PNG Safety Card:** Generates a clean downloadable PNG verdict card client-side for sharing on X, Telegram, or Discord.
- **Native Solana Actions / Blinks:** Spec-compliant `/actions.json` and `/api/actions/check/:mint` endpoints for anchoring safety receipts on-chain via Solana Memo.

---

## How CoinGecko API Is Used
SolCheck uses the **CoinGecko Analyst API** (strictly server-side on Vercel; never exposed to the browser) as its core intelligence engine:
1. **Live Trending Pools (`/onchain/networks/solana/trending_pools`):** Populates the one-tap trending Solana token grid on the home page.
2. **Global Token Search (`/onchain/search/pools?network=solana`):** Lets newcomers search any Solana token by name/symbol.
3. **Token, Liquidity & 24h OHLCV Inspection (`/onchain/networks/solana/tokens/{mint}`, `/pools`, `/ohlcv/hour`):** Evaluates reserve liquidity depth, 24h volume, FDV/liquidity stretch, pool age, 1h buy/sell order flow, and renders the 24-hour SVG sparkline.
4. **Wallet X-Ray Pricing (`/onchain/simple/networks/solana/token_price/{addresses}`):** Values every SPL holding in a user's wallet and flags unpriced/illiquid tokens.

*Attribution: Market and on-chain pool data provided by [CoinGecko API](https://www.coingecko.com/en/api).*

---

## How Solana Is Used
1. **On-Chain Mint & Freeze Authority Verification:** Queries live Solana Mainnet RPC (`getParsedAccountInfo`) to check whether `mintAuthority` and `freezeAuthority` are revoked.
2. **Wallet SPL Scanner:** Queries `getParsedTokenAccountsByOwner` for live Wallet X-Ray health checks.
3. **Native Solana Actions / Blinks (`/actions.json` & `/api/actions/check/:mint`):** Exposes spec-compliant Solana Blinks with `X-Action-Version` and `X-Blockchain-Ids` headers for anchoring verifiable on-chain Memo transactions (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`).
4. **Browser Wallet Connect & Jupiter Handoff:** Supports Phantom / Solflare browser connection and direct Jupiter swap links.

---

## Local Setup
```bash
cp .env.example .env
# Add your COINGECKO_API_KEY to .env (NEVER commit .env)
npm install
npm run typecheck && npm run build && npm test
npm run dev
```
