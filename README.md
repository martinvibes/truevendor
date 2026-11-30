<p align="center">
  <img src="docs/media/logo.svg" width="88" alt="TrueVendor logo" />
</p>

<h1 align="center">TrueVendor</h1>

<p align="center"><b>Check before you pay.</b><br/>Confirmation of Payee for Instagram, TikTok and WhatsApp sellers, built on QIE ID and QIE Mainnet.</p>

<p align="center">
  <a href="https://tvendor.vercel.app"><img alt="Live on QIE Mainnet" src="https://img.shields.io/badge/live-QIE%20Mainnet-1F8A4C?style=flat-square" /></a>
  <a href="https://youtu.be/VD5WLrNJBRA"><img alt="Demo video, 3 minutes" src="https://img.shields.io/badge/demo-3%20min%20video-E3A23B?style=flat-square&logo=youtube&logoColor=white" /></a>
  <a href="#mainnet-proof"><img alt="5 contracts verified" src="https://img.shields.io/badge/contracts-5%20verified-0E1524?style=flat-square" /></a>
  <img alt="QIE ID" src="https://img.shields.io/badge/identity-QIE%20ID-0E1524?style=flat-square" />
  <img alt="447 tests passing" src="https://img.shields.io/badge/tests-447%20passing-1F8A4C?style=flat-square" />
  <img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-E3A23B?style=flat-square" />
</p>

<p align="center">
  <a href="https://tvendor.vercel.app"><b>Live app</b></a> ·
  <a href="https://youtu.be/VD5WLrNJBRA"><b>Demo video</b></a> ·
  <a href="https://tvendor.vercel.app/?q=%40martinvibes_"><b>Try a look-alike</b></a> ·
  <a href="#mainnet-proof"><b>Mainnet proof</b></a> ·
  <a href="https://tvendor.vercel.app/developers"><b>API</b></a> ·
  <a href="#see-it"><b>Screenshots</b></a>
</p>

<p align="center">
  <a href="https://tvendor.vercel.app"><img src="docs/media/banner.png" width="100%" alt="TrueVendor: check before you pay. Read live from QIE Mainnet" /></a>
</p>

A buyer pastes whatever the seller sent them: a profile link, a handle, a WhatsApp number, a bank account number or a wallet
address. TrueVendor answers the way a bank's payee check does, from records on QIE Mainnet:

| Verdict | Means |
|---|---|
| **Match** | This page, number or wallet belongs to a verified seller, and these are their payout addresses. |
| **Close match** | It imitates a verified seller, for example `@martinvibes_` for `@martinvibez_`, or a wallet with the same first and last characters. The genuine seller is shown. |
| **No match** | The seller is verified, but the payment details they sent are not theirs. |
| **Not verified** | Nothing vouches for it. It is never labelled a scam. |

Sellers prove their pages once with their QIE ID, gas-free. Buyers never need a wallet, an account or a fee.

Built for **QIE Blockchain Hackathon 3.0**, Consumer Apps & Social track.

- Live app: https://tvendor.vercel.app (also https://b4pay.vercel.app)
- Demo video (3 min): https://youtu.be/VD5WLrNJBRA
- Public API: `curl "https://tvendor.vercel.app/api/v1/check?q=@martinvibes_"`
- Docs: [architecture](docs/architecture.md), [threat model](docs/threat-model.md), [demo video and walkthrough](docs/demo.md)
- Licence: MIT

> Every verdict in the live app is read from QIE Mainnet. Nothing is mocked.

## Demo video

<p align="center">
  <a href="https://youtu.be/VD5WLrNJBRA"><img src="docs/media/demo-video.jpg" width="100%" alt="Watch the TrueVendor demo on YouTube" /></a>
</p>

<p align="center"><b><a href="https://youtu.be/VD5WLrNJBRA">Watch the 3-minute demo on YouTube</a></b><br/>
The problem, why QIE, the buyer checks, the seller dashboard, receipts, Protected Pay, the API and the mainnet proof.
Chapters and a self-guided walkthrough are in <a href="docs/demo.md">docs/demo.md</a>.</p>

---

## The problem

In Lagos you buy shoes, phones and hair from Instagram pages. You pay up front, by bank transfer or in USDT, to whatever
details the page sends you.

Nigerian social commerce was worth about $2bn in 2025 ([GlobeNewswire](https://rss.globenewswire.com/news-release/2025/05/20/3084775/28124/en/Nigeria-Social-Commerce-Market-Growth-Databook-2025-Projected-3-96-Billion-Expansion-for-Nigeria-s-Social-Commerce-by-2030.html)), and more than half of the small businesses that sell online do it only through social media ([GSMA](https://www.gsma.com/mobilefordevelopment/resources/webinar-e-commerce-in-nigeria-unleashing-the-opportunity-for-msmes/)). The signature fraud is the **cloned page**: someone copies a real vendor's photos under a near-identical handle, takes payment, then blocks the buyer ([Daily Trust](https://dailytrust.com/?p=1830052)). Social engineering was about 47% of Nigerian bank fraud volume in 2025 ([Legit.ng](https://www.legit.ng/business-economy/industry/1693827-n2585bn-2025-nibss-reveals-biggest-fraud-technique-nigerian-banks)). Buyers who pay in USDT on TRON also face address poisoning, a look-alike address planted in their history ([CoinLaw](https://coinlaw.io/address-poisoning-scam-statistics/)).

Banks in the UK check the payee's name before a transfer. Nobody checks an Instagram page. Today the options are escrow
apps that charge 1.5–5% and volunteer "exposer" pages. Neither gives an honest seller an identity a buyer can check in
five seconds. TrueVendor does.

## 60-second tour for judges

Prefer to watch? The [3-minute demo video](https://youtu.be/VD5WLrNJBRA) covers the same ground and the seller side.

1. Open **[`@martinvibes_`](https://tvendor.vercel.app/?q=%40martinvibes_)**. **Close match**: the page shows the one
   character that differs and names the real seller, `japxx006.qie`.
2. Open **[`@martinvibez_`](https://tvendor.vercel.app/?q=%40martinvibez_)**. **Match**, with "Pay only here": the payout
   addresses come live from the seller's QIE ID record.
3. Open the seller's pass, **[`/v/japxx006.qie`](https://tvendor.vercel.app/v/japxx006.qie)**: verified pages, who
   verified them and when, and a record that only co-signed deliveries can raise.
4. Follow the [mainnet proof](#mainnet-proof). The registration, the review request and the approval behind that seller
   are transactions on QIE Mainnet you can open on the explorer.
5. Run `curl "https://tvendor.vercel.app/api/v1/check?q=@martinvibes_"`. The app renders exactly this JSON.

## See it

Every frame below is the live app on QIE Mainnet. No mock-ups.

<table>
  <tr>
    <td width="33%"><img src="docs/media/m-close-match.png" alt="Close match on a phone" /><br/><sub><b>Close match.</b> One character off. The real seller is named.</sub></td>
    <td width="33%"><img src="docs/media/m-match.png" alt="Match on a phone" /><br/><sub><b>Match.</b> "Pay only here", read from the seller's QIE ID.</sub></td>
    <td width="33%"><img src="docs/media/m-profile.png" alt="Seller pass on a phone" /><br/><sub><b>Seller pass.</b> What a buyer sees from a shared link.</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/media/close-match.png" alt="Checker, close match" /><br/><sub><b>The checker.</b> Paste what the seller sent. Buyers need no wallet.</sub></td>
    <td width="50%"><img src="docs/media/profile.png" alt="Seller pass" /><br/><sub><b>Seller pass.</b> Verified pages, payout addresses and a co-signed record.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/sell.png" alt="Seller sign-up" /><br/><sub><b>For sellers.</b> Connect a wallet; QIE Mainnet is added to it automatically.</sub></td>
    <td><img src="docs/media/seller-dashboard.png" alt="Seller dashboard" /><br/><sub><b>Seller dashboard.</b> A verified seller's home: pages, receipts, deliveries, payouts.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/media/developers.png" alt="API reference" /><br/><sub><b>Public API.</b> Free, no key, CORS on. The sample response is fetched live.</sub></td>
  </tr>
</table>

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

    S->>W: Connect QIE Wallet or MetaMask, enter ada.qie
    W->>R: register("ada.qie") (gas-free, ERC-2771)
    R->>Q: resolve ada.qie → must equal seller wallet
    S->>S: Put bio code TV-7K2M9Q in Instagram bio
    S->>R: requestBinding(Instagram, keccak("ada.fashion"))
    A->>R: approveRequest (after checking the code)
    B->>W: "instagram.com/ada_fashion" + TRON address they were sent
    W->>R: Read verified pages
    W->>Q: Read ada.qie payout records
    W-->>B: CLOSE MATCH: did you mean @ada.fashion (ada.qie)?
    S->>B: Signed delivery receipt link
    B->>R: Co-sign → TradeLog.record (gas-free)
```

- **QIE ID is the root identity.** A seller registers with a `.qie` name, and the registry checks on-chain that the name resolves to the caller. Payout addresses (QIE/EVM, TRON, Bitcoin, Solana) are read live from the name's QIE ID records, so only the name's owner can change where buyers are told to pay. Payment can happen on any chain; QIE is where it is verified.
- **Pages are bound with bio codes.** The code is derived from (chain, registry, seller wallet, platform, handle). A copycat requesting the same handle from their own wallet gets a different code, which they can't place in the real seller's bio. Each handle can be bound to only one seller at a time, and bindings expire after 180 days because handles get sold and hijacked.
- **WhatsApp numbers never go on-chain.** The registry stores an HMAC-SHA256 commitment under a server pepper (an 11-digit number space is trivial to brute-force from a plain hash) plus a masked hint such as `+234 *** *** 4567`.
- **Bank accounts are published by the seller, privately.** A seller adds the NUBANs they take transfers into. Only an HMAC commitment and a masked label such as `GTBank ····6789` go on-chain. A buyer's account check matches when exactly one verified seller lists it, and calls out an account that copies the last four digits. Nobody attests these, so the result tells the buyer to compare the account name their bank shows.
- **Look-alikes are caught.** Handles are compared with homoglyph folding (`0`→`o`, `rn`→`m`), separator and affix rules, and Damerau–Levenshtein distance. Addresses are compared on their first and last characters, the way poisoning attacks imitate them.
- **The track record can't be faked by one side.** A seller's delivery count comes only from EIP-712 receipts signed by both seller and buyer. It shows distinct buyers, so 40 receipts from one wallet look like one buyer. Buyers can open a dispute for 60 days, and the seller can reply in public.
- **ProtectedPay holds the money when a buyer wants it held.** The buyer funds the seller-signed receipt in QUSDC, or in native QIE swapped on QIEDEX within the QIE/USD oracle price. Confirming delivery releases it to the seller and records the co-signed trade; the seller can refund at any time and claim after the protection window; a dispute freezes it for a reviewer to settle.
- **Everything is gas-free.** Sellers and buyers only sign; the relayer submits through an OpenZeppelin `ERC2771Forwarder`. The relay forwards only an allowlisted set of calls, simulates each one as the signer first, and rate-limits by IP and by sender.
- **Wallet setup is automatic.** Connecting asks the wallet to switch to QIE Mainnet and, if it doesn't know the chain yet, to add it with the RPC and explorer filled in. Nobody types a chain ID.

## How QIE is used

| QIE component | What TrueVendor does with it |
|---|---|
| **QIE Mainnet** | All five contracts, every seller registration, review, approval, receipt and escrow. Verdicts are read from chain at request time. |
| **QIE ID** | The seller's identity and the source of truth for payout addresses. `QieIdAdapter` resolves names and records on-chain (Hovr metadata), so the registry can require name ownership. |
| **QIE Wallet** | Offered first on connect (EIP-6963); MetaMask and other injected wallets also work. |
| **QUSDC** | ProtectedPay holds stablecoin payments in escrow until the buyer confirms delivery. |
| **QIEDEX** | A buyer paying in native QIE is swapped to QUSDC through the QIEDEX router inside the escrow call. |
| **QIE/USD oracle** | Bounds that swap: ProtectedPay rejects a price that is stale or too far from the oracle. |

## Mainnet proof

All contracts are deployed on QIE Mainnet (chain 1990) and source-verified on the [QIE explorer](https://mainnet.qie.digital).
Addresses are also in [`contracts/deployments/1990.json`](contracts/deployments/1990.json) (start block `12279415`).

| Contract | Address |
|---|---|
| `TrueVendorRegistry` | [`0xb8F9Ba32e4C26848FA596Dc0a52Dbada3512044f`](https://mainnet.qie.digital/address/0xb8F9Ba32e4C26848FA596Dc0a52Dbada3512044f) |
| `TradeLog` | [`0x444fC299c789d5d1A7c28BD58fF9aAe94757FDB5`](https://mainnet.qie.digital/address/0x444fC299c789d5d1A7c28BD58fF9aAe94757FDB5) |
| `ProtectedPay` | [`0xF6AbC2B78e90187Ae710CC8d98c08E4FEa92F25d`](https://mainnet.qie.digital/address/0xF6AbC2B78e90187Ae710CC8d98c08E4FEa92F25d) |
| `QieIdAdapter` | [`0x05af2348880743b57387482C48f8ad347860dD33`](https://mainnet.qie.digital/address/0x05af2348880743b57387482C48f8ad347860dD33) |
| `ERC2771Forwarder` (gas-free relay) | [`0x13b8FA61a98B90c958f09849357d3DCB5459Dba5`](https://mainnet.qie.digital/address/0x13b8FA61a98B90c958f09849357d3DCB5459Dba5) |

The first verified seller, `japxx006.qie` with Instagram `@martinvibez_`, was set up through the app's own UI from
MetaMask. The seller only signed; the relayer paid the gas.

| Step | Transaction |
|---|---|
| Seller registers `japxx006.qie` (gas-free) | [`0xccc05ec5…cb48ed`](https://mainnet.qie.digital/tx/0xccc05ec5838410fac75650cebcc37f788517ec44af80ef4e857ab272cfcb48ed) |
| Seller requests review of `@martinvibez_` (gas-free) | [`0xc01899b7…b4f62f`](https://mainnet.qie.digital/tx/0xc01899b7f68d5da5778286608bb4c3670180b5347ad2dba91e7fa84547f4b62f) |
| Attester "TrueVendor Verify" approves it, valid 180 days | [`0x200cae15…59bb55`](https://mainnet.qie.digital/tx/0x200cae1552aa16ed4d8e8ff7996f9c986c1271ba8913971af607d5d77059bb55) |
| Seller publishes a bank account, masked (gas-free) | [`0x8d7a4551…049e9f`](https://mainnet.qie.digital/tx/0x8d7a45517afb3e974cf0beb48089d1ef8e866cf68320c4d8289cdf601c049e9f) |

## Security model

The full table is in the [threat model](docs/threat-model.md). In short:

- **No personal numbers on-chain.** Phone and bank numbers are stored only as peppered HMAC commitments with a masked hint.
- **A name owner controls their payout addresses.** They live in the seller's QIE ID record, not in TrueVendor.
- **A copycat can't reuse a bio code.** Codes are bound to the requesting wallet.
- **One handle, one seller.** A second claim on a bound handle is refused until the first binding ends.
- **Every decision is public.** Requests, approvals, rejections and revocations are on-chain, with the attester's label.
- **The relayer can't be turned against users.** It forwards only allowlisted calls that the user signed, after simulating them.

## Honest limits

- **Verification is only as good as the attester.** Launch runs with one attester key operated by TrueVendor; the registry supports several, each publicly labelled, and every decision is on-chain.
- **Bio codes are checked by a person, not by platform APIs.** This avoids scraping platforms' private endpoints. OAuth-based proofs can be added as another attester method.
- **A verified seller can still be dishonest.** TrueVendor proves who controls an account. Co-signed deliveries, distinct buyers, disputes and account age are shown so buyers can judge, and the copy never calls anyone a scammer.
- **Bank accounts are self-declared.** A seller can list any account, including one that isn't theirs, so a bank match says "on this seller's profile", not "verified". Several sellers listing one account is reported as ambiguous, never as a match.
- **Rate limits and the registry cache are per server instance.** That's enough for a single deployment; a shared store is the next step at scale.

## Run it yourself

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

The setup script uses only anvil's public development keys. It deploys the full stack to the fork and redirects the real
premium name `anish.qie` to anvil account #2, so the seller flow runs against genuine QIE ID contracts.

### Deploy to QIE Mainnet

```bash
cp contracts/.env.example contracts/.env   # add DEPLOYER_PRIVATE_KEY, ATTESTER
cd contracts
forge script script/Deploy.s.sol --rpc-url qie --broadcast --slow
forge verify-contract <address> <Contract> --verifier blockscout --verifier-url https://mainnet.qie.digital/api/
```

Addresses are written to `contracts/deployments/1990.json`. `pnpm contracts:web-env` prints them as the web app's public environment variables (see [`apps/web/.env.example`](apps/web/.env.example)). Add a funded `RELAYER_PRIVATE_KEY` and a random 32-byte `PHONE_PEPPER` alongside them; the pepper also keeps bank account numbers private. `PROTECTED_PAY_RELEASE_DELAY`, `PROTECTED_PAY_MAX_PRICE_AGE` and `PROTECTED_PAY_MAX_SLIPPAGE_BPS` tune ProtectedPay at deploy (see [`contracts/.env.example`](contracts/.env.example)); with `OWNER` set, accept ownership of the registry and ProtectedPay from that wallet.

## Development

```bash
pnpm contracts:test   # 157 Foundry tests: unit, fuzz, gas-free flows, and a live QIE Mainnet fork suite (QIE_RPC_URL)
pnpm test             # 257 core unit tests, 15 web unit tests
# End to end through the HTTP API on the fork (app running): 18 tests across pages, receipts,
# ProtectedPay and bank accounts.
E2E_BASE_URL=http://localhost:3000 FORK_RPC_URL=http://127.0.0.1:8545 pnpm --filter @truevendor/web test
```

The EIP-712 receipt digest is asserted to the same golden value in Solidity and TypeScript, so the two encoders can't
drift. CI runs formatting, the contract suite, an ABI drift check, typecheck, lint, unit tests and a production build on
every push.

```
contracts/       TrueVendorRegistry, TradeLog, ProtectedPay, QieIdAdapter (Solidity 0.8.24, Shanghai EVM)
packages/core/   framework-free TypeScript: input parsing, look-alike engine, QIE ID client, verdicts, receipts, bio codes
apps/web/        Next.js 15: checker, seller pass /v/<name>, seller app /sell, receipts /r/…, attester console /attest,
                 public API /api/v1/check, gas-free relay
docs/            architecture, threat model, demo script
```

## What's next

- **More attesters.** Market associations and logistics partners as labelled attesters, so verification doesn't depend on one key.
- **OAuth proofs** where platforms allow them, alongside bio codes.
- **Check without leaving the chat.** A WhatsApp bot and a browser extension that answer from the same API.
- **Banks and fintechs.** A payee-check endpoint they can call before a transfer to a social seller.

## Licence

[MIT](LICENSE)
