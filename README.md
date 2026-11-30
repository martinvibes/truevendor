# TrueVendor

**Check before you pay.** Confirmation of Payee for Instagram, WhatsApp and TikTok sellers, built on QIE ID and QIE Mainnet.

A buyer pastes whatever the seller gave them: a profile link, a handle, a WhatsApp number, a bank account number, a wallet address. TrueVendor answers the way a bank's payee check does:

| Verdict | Means |
|---|---|
| **Match** | This page, number or wallet belongs to a verified seller, and these are their payout addresses. |
| **Close match** | It imitates a verified seller, for example `@ada_fashion` for `@ada.fashion`, or a wallet with the same first and last characters. The genuine seller is shown. |
| **No match** | The seller is verified, but the payment details they sent are not theirs. |
| **Not verified** | Nothing vouches for it. It is never labelled a scam. |

## Live on QIE Mainnet

**App:** https://tvendor.vercel.app (also https://b4pay.vercel.app)

Try it: check [`@martinvibez_`](https://tvendor.vercel.app/?q=%40martinvibez_), a verified seller (**Match**, `japxx006.qie`), then the
look-alike [`@martinvibes_`](https://tvendor.vercel.app/?q=%40martinvibes_) (**Close match**). The same answers come from the API:
`curl "https://tvendor.vercel.app/api/v1/check?q=@martinvibes_"`.

All contracts are deployed on QIE Mainnet (chain 1990) and source-verified on the explorer:

| Contract | Address |
|---|---|
| `TrueVendorRegistry` | [`0xb8F9Ba32e4C26848FA596Dc0a52Dbada3512044f`](https://mainnet.qie.digital/address/0xb8F9Ba32e4C26848FA596Dc0a52Dbada3512044f) |
| `TradeLog` | [`0x444fC299c789d5d1A7c28BD58fF9aAe94757FDB5`](https://mainnet.qie.digital/address/0x444fC299c789d5d1A7c28BD58fF9aAe94757FDB5) |
| `ProtectedPay` | [`0xF6AbC2B78e90187Ae710CC8d98c08E4FEa92F25d`](https://mainnet.qie.digital/address/0xF6AbC2B78e90187Ae710CC8d98c08E4FEa92F25d) |
| `QieIdAdapter` | [`0x05af2348880743b57387482C48f8ad347860dD33`](https://mainnet.qie.digital/address/0x05af2348880743b57387482C48f8ad347860dD33) |
| `ERC2771Forwarder` (gasless relay) | [`0x13b8FA61a98B90c958f09849357d3DCB5459Dba5`](https://mainnet.qie.digital/address/0x13b8FA61a98B90c958f09849357d3DCB5459Dba5) |

It reads QIE ID (Hovr metadata) for names and payout addresses, the QIE/USD oracle and QIEDEX for ProtectedPay pricing,
and QUSDC for stablecoin payments. Addresses are also in [`contracts/deployments/1990.json`](contracts/deployments/1990.json).

## The problem

Nigerian social commerce was worth about $2bn in 2025 ([GlobeNewswire](https://rss.globenewswire.com/news-release/2025/05/20/3084775/28124/en/Nigeria-Social-Commerce-Market-Growth-Databook-2025-Projected-3-96-Billion-Expansion-for-Nigeria-s-Social-Commerce-by-2030.html)). More than half of the small businesses that sell online do it only through social media ([GSMA](https://www.gsma.com/mobilefordevelopment/resources/webinar-e-commerce-in-nigeria-unleashing-the-opportunity-for-msmes/)). The signature scam is the **cloned page**: a fraudster copies a real vendor's photos under a near-identical handle, takes payment up front, then blocks the buyer ([Daily Trust](https://dailytrust.com/?p=1830052)). Social engineering accounted for about 47% of Nigerian bank fraud volume in 2025 ([Legit.ng](https://www.legit.ng/business-economy/industry/1693827-n2585bn-2025-nibss-reveals-biggest-fraud-technique-nigerian-banks)). Many of these buyers pay in USDT on TRON, where address poisoning (a look-alike address planted in your history) causes single losses in the millions ([CoinLaw](https://coinlaw.io/address-poisoning-scam-statistics/)).

Today the defences are escrow apps charging 1.5–5% and volunteer "scam exposer" pages. Neither gives an honest seller an identity that a buyer can check in five seconds.

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor S as Seller
    participant W as TrueVendor web
    participant R as Registry (QIE Mainnet)
    participant Q as QIE ID
    actor A as Attester
    actor B as Buyer

    S->>W: Connect QIE Wallet, enter ada.qie
    W->>R: register("ada.qie") (gasless, ERC-2771)
    R->>Q: resolve ada.qie → must equal seller wallet
    S->>S: Put bio code TV-7K2M9Q in Instagram bio
    S->>R: requestBinding(Instagram, keccak("ada.fashion"))
    A->>R: approveRequest (after checking the code)
    B->>W: "instagram.com/ada_fashion" + TRON address they were sent
    W->>R: Read verified pages
    W->>Q: Read ada.qie payout records
    W-->>B: CLOSE MATCH: did you mean @ada.fashion (ada.qie)?
    S->>B: Signed delivery receipt link
    B->>R: Co-sign → TradeLog.record (gasless)
```

- **QIE ID is the root identity.** A seller registers with a `.qie` name, and the registry checks on-chain that the name resolves to the caller. Payout addresses (QIE/EVM, TRON, Bitcoin, Solana) are read live from the name's QIE ID records, so only the name's owner can change where buyers are told to pay. Payment can happen on any chain; QIE is where it is verified.
- **Pages are bound with bio codes.** The code is derived from (chain, registry, seller wallet, platform, handle). A copycat requesting the same handle from their own wallet gets a different code, which they can't place in the real seller's bio. Each handle can be bound to only one seller at a time, and bindings expire after 180 days because handles get sold and hijacked.
- **WhatsApp numbers never go on-chain.** The registry stores an HMAC-SHA256 commitment under a server pepper (an 11-digit number space is trivial to brute-force from a plain hash) plus a masked hint such as `+234 *** *** 4567`.
- **Bank accounts are published by the seller, privately.** A seller adds the NUBANs they take transfers into. Only an HMAC commitment (under the same server pepper, with its own tag) and a masked label such as `GTBank ····6789` go on-chain. A buyer's account check matches when exactly one verified seller lists it; the payee check matches only the named seller's own list and calls out an account that copies the last four digits. Nobody attests these, so the result tells the buyer to compare the account name their bank shows.
- **Look-alikes are caught.** Handles are compared with homoglyph folding (`0`→`o`, `rn`→`m`), separator and affix rules, and Damerau–Levenshtein distance. Addresses are compared on their first and last characters, the way poisoning attacks imitate them.
- **The track record can't be faked by one side.** A seller's delivery count comes only from EIP-712 receipts signed by both seller and buyer. It shows distinct buyers, so 40 receipts from one wallet look like one buyer. Buyers can open a dispute for 60 days, and the seller can reply in public.
- **ProtectedPay holds the money when a buyer wants it held.** The buyer funds the seller-signed receipt in QUSDC, or in native QIE swapped on QIEDEX within the QIE/USD oracle price. Confirming delivery releases it to the seller and records the co-signed trade; the seller can refund at any time and claim after the protection window; a dispute freezes it for a TrueVendor reviewer to settle.
- **Everything is gasless.** Sellers and buyers sign; the relayer submits through an OpenZeppelin `ERC2771Forwarder`. The relay only forwards an allowlisted set of calls, simulates each one as the signer first, and rate-limits by IP and by sender.

## What's in the box

| Path | What |
|---|---|
| [`contracts/`](contracts) | `TrueVendorRegistry`, `TradeLog`, `ProtectedPay`, `QieIdAdapter` (Solidity 0.8.24, Shanghai EVM). Foundry tests including fuzzing and a live QIE Mainnet fork suite. |
| [`packages/core/`](packages/core) | Framework-free TypeScript: identifier parsing, look-alike engine, QIE ID client, verdict engine, receipt encoding, bio codes. |
| [`apps/web/`](apps/web) | Next.js 15 app: the buyer checker, seller profiles `/v/<name>`, seller dashboard `/sell`, receipt confirmation `/r/…`, attester console `/attest`, public API `/api/v1/check`. |
| [`docs/`](docs) | [Architecture](docs/architecture.md), [threat model](docs/threat-model.md), [demo script](docs/demo.md). |

### Public API

```bash
curl "https://<host>/api/v1/check?q=instagram.com/ada_fashion&payee=TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g"
```

Free, no key, CORS-enabled. The web app renders exactly what the API returns. See `/developers` for the full reference and a live sample.

## Run it locally against a QIE Mainnet fork

Requirements: Node 20.18+, pnpm 10, [Foundry](https://getfoundry.sh).

```bash
git clone --recurse-submodules https://github.com/martinvibes/truevendor && cd truevendor
pnpm install

# 1. Fork QIE Mainnet (real QIE ID contracts and records)
anvil --fork-url https://rpc1mainnet.qie.digital --chain-id 1990

# 2. Deploy, point a real premium QIE ID at a test seller (fork only), write apps/web/.env.local
./scripts/fork-setup.sh

# 3. Run the app
pnpm dev   # http://localhost:3000
```

The setup script uses only anvil's public development keys. It deploys the full stack to the fork and redirects the real premium name `anish.qie` to anvil account #2, so the seller flow runs against genuine QIE ID contracts.

## Tests

```bash
pnpm contracts:test   # 149 Foundry tests (unit, fuzz, gasless flows); 8 fork tests run with QIE_RPC_URL set
pnpm test             # 257 core unit tests, 9 web unit tests
# End to end through the HTTP API on the fork (app running): 18 tests across channels, receipts,
# ProtectedPay and bank accounts. They also leave the demo state the docs walk through.
E2E_BASE_URL=http://localhost:3000 FORK_RPC_URL=http://127.0.0.1:8545 pnpm --filter @truevendor/web test
```

The EIP-712 receipt digest is asserted to the same golden value in Solidity and TypeScript, so the two encoders can't drift. CI runs formatting, the contract suite, an ABI drift check, typecheck, lint, unit tests and a production build.

## Deploy to QIE Mainnet

```bash
cp contracts/.env.example contracts/.env   # add DEPLOYER_PRIVATE_KEY, ATTESTER
cd contracts && source .env
forge script script/Deploy.s.sol --rpc-url qie --broadcast --slow
forge verify-contract <address> <Contract> --verifier blockscout --verifier-url https://mainnet.qie.digital/api/
```

Addresses are written to `contracts/deployments/1990.json`. `pnpm contracts:web-env` prints them as the web app's public environment variables (see [`apps/web/.env.example`](apps/web/.env.example)). Add a funded `RELAYER_PRIVATE_KEY` and a random 32-byte `PHONE_PEPPER` alongside them; the pepper also keeps bank account numbers private. `PROTECTED_PAY_RELEASE_DELAY`, `PROTECTED_PAY_MAX_PRICE_AGE` and `PROTECTED_PAY_MAX_SLIPPAGE_BPS` tune ProtectedPay at deploy (see [`contracts/.env.example`](contracts/.env.example)); with `OWNER` set, accept ownership of the registry and ProtectedPay from that wallet.

## Limitations, stated plainly

- **Verification is only as good as the attester.** Launch runs with one attester key operated by TrueVendor; the registry supports several, each publicly labelled, and every decision is on-chain.
- **Bio codes are checked by a person, not by platform APIs.** This avoids scraping platforms' private endpoints. OAuth-based proofs can be added as another attester method.
- **A verified seller can still be dishonest.** TrueVendor proves who controls an account. Co-signed deliveries, distinct buyers, disputes and account age are shown so buyers can judge, and the copy never calls anyone a scammer.
- **Bank accounts are self-declared.** A seller can list any account, including one that isn't theirs, so a bank match says "on this seller's profile", not "verified". Several sellers listing one account is reported as ambiguous, never as a match.
- **Rate limits and the registry cache are per server instance.** That's enough for a single deployment; a shared store is the next step at scale.

## License

[MIT](LICENSE)
