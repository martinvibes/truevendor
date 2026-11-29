# Architecture

TrueVendor has three layers. Each can be used without the one above it.

```
apps/web            Next.js: checker UI, seller dashboard, attester console, public API, gas relay
   │ uses
packages/core       TypeScript: parsing, look-alikes, QIE ID client, registry reader, verdicts, receipts
   │ reads
contracts           QIE Mainnet: TrueVendorRegistry, TradeLog, ProtectedPay, QieIdAdapter, ERC2771Forwarder
   │ reads
QIE ID              Free (QIE Wallet) and premium (Hovr) name metadata contracts
```

## Contracts

### `QieIdAdapter`

Resolves a `.qie` name to a record value by querying every QIE ID metadata contract in the same priority order as the official resolver. A source that reverts or returns empty is treated as "no record". The premium contract reverts for unknown names, and that must not block resolution from the free contract.

### `TrueVendorRegistry`

Holds sellers, their bound sales channels, and the request queue.

- **Sellers** register with a QIE ID. `register(name)` resolves the name's `evm` record through the adapter and reverts with `NameNotOwned` unless it equals the caller. `isNameCurrent(vendor)` re-checks this on every read, so a seller who sells their name stops matching immediately.
- **Channels** are keyed by `keccak256(platform, subject)`. For public platforms the subject is `keccak256(normalisedHandle)`, and the registry rejects handles that aren't already normalised. For WhatsApp the subject is an opaque HMAC commitment, and the display string must be a short masked hint.
- **Requests** flow `pending → approved | rejected | cancelled`. Each seller has at most one open request per channel, so the attester queue never has duplicates. Approval reverts if the channel is actively bound to a different seller. Moving a page between sellers requires a public revocation first.
- **Bindings** carry an expiry (at most 365 days; the app uses 180) and can be revoked by the seller, any attester, or the owner.
- **Attesters** are added by the owner (`Ownable2Step`), each with a public label shown next to every binding they approved.
- **Payee accounts** are bank accounts a registered seller publishes with `addPayeeAccount(subject, display)` and withdraws with `removePayeeAccount(subject)`; no attester is involved. The subject is an HMAC commitment of the NUBAN from `/api/bank-account` and the display a masked label of at most 48 bytes. Up to 10 per seller; two sellers may list the same subject, so nobody can squat a real seller's account. `payeeAccountsOf(vendor)` and `hasPayeeAccount(vendor, subject)` read them.

### `TradeLog`

Records delivery receipts that carry both the seller's and the buyer's EIP-712 signatures (`SignatureChecker`, so ERC-1271 smart accounts work).

```
Receipt(address vendor, address buyer, bytes32 orderHash, uint128 amount, bytes8 currency, uint64 deadline)
```

- `orderHash = keccak256(abi.encode("truevendor:order:v1", description, salt))`. The description and salt stay in the receipt link, not on-chain.
- Each (vendor, orderHash) can be recorded once. Self-trades, unregistered sellers and expired receipts revert.
- Per-seller stats (trades, distinct buyers, open and total disputes, first and last trade) are maintained on write, so reading a profile costs one call.
- The buyer can open a dispute within 60 days (the receipt page finds the trade with `tradeIdOf(vendor, orderHash)`) and withdraw it later. The seller replies publicly from the dashboard, which lists their deliveries with `tradeIdsOf`; replying again replaces the reply.
- The buyer's reason and the seller's latest reply are kept in storage (`disputeNotesOf`) as well as in events. QIE's public RPCs serve `eth_getLogs` at most 10,000 blocks (about 10 hours) per call, so reading text from storage keeps the app free of an event indexer.

### `ProtectedPay`

Escrow for a seller-signed receipt, settled in QUSDC (6 decimals).

- `fund(vendor, receipt, signature)` takes QUSDC the buyer approved. `fundWithQie(...)` takes native QIE and buys the exact QUSDC on QIEDEX (`swapETHForExactTokens`), bounded by the QIE/USD oracle (staleness and slippage caps) and the buyer's own maximum; unused QIE is refunded. The escrow id is `keccak256(vendor, orderHash)`.
- `confirmDelivery(id, vendorSignature, buyerSignature)` releases the money to the seller and records the trade in `TradeLog` with both signatures. The web app submits it for the buyer (`/api/escrow/confirm`), since the buyer's receipt signature is the authorisation.
- The seller can `refund` at any time and `claim` once the protection window (`releaseAfter`) has passed without a dispute. A buyer's `openDispute` freezes the escrow; the seller can `respond` and refund, and the owner or any attester settles it with `resolveDispute(id, refundAmount, note)` (refund any part, pay the rest to the seller).
- Every action emits an event, and reasons, replies and resolutions are also kept in storage (`disputeNotesOf`).

### Gas sponsorship

Every user-facing write goes through OpenZeppelin's `ERC2771Forwarder`. The user signs a `ForwardRequest`, and the web app's `/api/relay`:

1. checks the target is the registry, trade log or ProtectedPay and the selector is on an allowlist (attester, owner and resolver functions are never sponsored, and neither is `fundWithQie`, which needs the buyer's QIE);
2. caps gas and the deadline window, and rate-limits by IP and by signer;
3. calls `forwarder.verify`, then simulates the inner call **as the signer**, because the forwarder hides inner revert reasons, so the user gets "Another verified seller already holds this page" instead of `FailedCall`;
4. submits `execute` from the relayer key.

Without a relayer key the app falls back to the user's wallet sending the same call directly.

## Core library

- `identifiers.ts` turns anything a buyer might paste into a typed identifier: profile URLs for six platforms, `@handles`, `wa.me` links, Nigerian and international numbers, 10-digit NUBANs with an optional bank name (`bank.ts`), EVM, TRON, Bitcoin and Solana addresses, and `.qie` names. It catches mistyped addresses (wrong length, failed TRON or bech32 checksums) with a specific message.
- `lookalike.ts` folds confusables into a skeleton (`0→o`, `1/i→l`, `rn→m`, `vv→w`, `cl→d`, Cyrillic look-alikes, separators removed), then classifies a near-miss as `separator`, `homoglyph`, `affix` or `typo` (Damerau–Levenshtein, stricter for short handles). `isPoisonedLookalike` flags addresses that share the first and last characters but differ in between.
- `verdict.ts` is pure: `(identifier, RegistrySnapshot, now) → Verdict`. An exact active binding is a match, and an expired or revoked binding, or a seller whose QIE ID moved, downgrades to unverified. Otherwise look-alikes produce a close match with up to three suggestions. `confirmPayee` first requires the seller to match, then checks the payee against that seller's bindings, wallet, QIE ID payout records and published bank accounts. Bank accounts are matched by commitment, so the engine takes a server-side `bankAccountCommitment` like it takes `phoneCommitment`.
- `registry.ts` reads the whole registry in a handful of batched, paged calls and joins it with live QIE ID payout records into a `RegistrySnapshot`. `loadTrades` and `loadTrade` read a seller's deliveries with any dispute text.
- `escrow.ts` reads ProtectedPay (`ProtectedPayReader`) and says which escrow actions are open right now.
- `receipts.ts` and `verification.ts` hold the receipt typed data, the link codec and bio-code derivation, shared by browser and server.

## Web app

- The checker, `/v/<name>` and `/api/v1/check` all render `toApiVerdict(...)`, so the UI and API can't disagree.
- The server keeps one in-memory snapshot with stale-while-revalidate (fresh 20 s, max stale 120 s, concurrent requests share one in-flight read). Writes through the relay invalidate it.
- Phone numbers are committed server-side (`/api/phone`, strictly rate-limited) with HMAC-SHA256 under `PHONE_PEPPER`; the raw number never reaches the chain or the logs. Bank account numbers get the same treatment through `/api/bank-account`. The checker keeps numbers out of the URL.
- Wallets are discovered with EIP-6963, and QIE Wallet (`me.qiewallet`) is listed first.

## Bio codes

```
code = "TV-" + base32crockford(keccak256(abi.encode(
         "truevendor:bio-code:v1", chainId, registry, vendor, platform, subject))[0..4])[0..6]
```

The code is deterministic, so the attester console recomputes it from on-chain data with no server state. It is bound to the requesting wallet: a copycat requesting `@ada.fashion` gets a different code, which only the real owner of the Instagram account could place in its bio. Crockford base32 drops I, L, O and U, so codes survive being read aloud.

## Receipt links

`/r/<payload>` carries `[version, chainId, tradeLog, vendor, buyer, orderHash, amount, currency, deadline, description, salt, vendorSignature]` as base64url JSON. Version 2 appends the ProtectedPay address: the buyer pays into escrow instead of only co-signing, and the amount must be in QUSDC. Before the buyer sees anything, the server checks the deployment, the expiry and the seller's signature, recomputes `orderHash` from the description, and checks whether the order is already recorded.
