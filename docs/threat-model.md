# Threat model

What TrueVendor defends against, how, and what it deliberately does not claim.

| Threat | Defence | Residual risk |
|---|---|---|
| **Cloned page**: a copy of a real seller's Instagram under `@ada_fashion` | Only the seller who proved control of `@ada.fashion` is bound to it. The checker flags the clone as a close match and names the genuine seller. | A clone with a handle unlike the original gets "Not verified", not "Close match". The buyer is still told nothing vouches for it. |
| **Copycat tries to verify the real handle** | The bio code is derived from the requesting wallet. The copycat's code differs and can't be placed in the real bio. One active binding per handle, so approval reverts while the real seller holds it. | A hijacked Instagram account can be verified by the hijacker. Bindings expire, and the seller or an attester can revoke. |
| **Address poisoning**: payment details that copy the first and last characters of a real address | `confirmPayee` checks the exact address against the seller's QIE ID records and flags look-alikes by name. | None for addresses the seller published. Addresses they never published get a plain "No match". |
| **Seller changes their QIE ID or sells it** | `isNameCurrent` is re-checked on every read. When the name moves, every binding shows as unverified and the profile carries a warning. | None. |
| **Fake trade history** | Deliveries count only with both signatures, and distinct buyers are shown. Dispute history is on-chain. | Sybil buyers. Many wallets cost little, so the count is evidence, not proof. Weighting by buyer age is future work. |
| **Phone-number harvesting** from on-chain data | Only an HMAC under a server pepper plus a masked hint go on-chain. The commitment endpoint allows a burst of 10, then 4 guesses a minute, per IP. | If the pepper leaks, an attacker can recompute commitments for every number. Keep it in the host's secret store; rotating it invalidates WhatsApp bindings. |
| **Bank-account harvesting** from on-chain data | Only an HMAC under the server pepper (tag `truevendor:nuban:v1`) and a masked label go on-chain. `/api/bank-account` allows a burst of 10, then 4 a minute, per IP. | Each check is an online guess at an account, rate-limited like phone numbers. A leaked pepper exposes both. |
| **Seller lists someone else's account** | Accounts are self-published, so a match reads "on this seller's profile" and tells the buyer to check the account name their bank shows. An account listed by several sellers is reported as ambiguous. | A dishonest seller can list an account they don't own. Payee checks still tie it to that one seller. |
| **Swapped bank details mid-chat** (same last four digits) | `confirmPayee` checks the exact account against the seller's own list, names the published accounts, and calls out a copied last four digits. | None for sellers who published their accounts. |
| **Escrow price manipulation** when paying in QIE | The QUSDC amount is fixed by the signed receipt. QIE spent is bounded by the QIE/USD oracle (staleness and slippage caps) and the buyer's maximum; unused QIE is refunded. | A thin QIEDEX pool can make larger QIE payments revert; the buyer can pay in QUSDC instead. |
| **Relayer drained or abused** | An allowlist of target and selector, a gas cap, a short deadline, per-IP and per-sender limits, and simulation before broadcast. Failed simulations cost nothing. | A determined attacker with many IPs and wallets can spend relayer gas on valid but useless calls. Fund the relayer modestly and monitor it. |
| **Forged or edited receipt link** | The vendor signature is checked server-side and again on-chain. The description is bound by `orderHash`, and links expire after 14 days. A replay is rejected with "already recorded". | None known. |
| **Malicious or careless attester** | Attesters are labelled publicly, every decision is an on-chain event with the attester's address, and the owner can remove attesters. | Trust in the attester set is the core assumption. Launch has one attester. |
| **Defamation** | The product never says "scam" or "fraud". The worst wording is "Not verified" or "No match", with the reason. | None. |

## Non-goals

- Proving a seller is honest. TrueVendor proves control of accounts and payout addresses.
- Holding funds by default. Buyers pay the way they already do; ProtectedPay holds QUSDC only when the seller offers it and the buyer chooses it.
- Scraping platforms. Bio codes are checked by a person following a public profile link, not by calling private platform APIs.

## Keys and secrets

| Secret | Where | Blast radius |
|---|---|---|
| `DEPLOYER_PRIVATE_KEY` | Used once to deploy, then ownership can move with `Ownable2Step` | Owner powers: add and remove attesters, revoke bindings |
| Attester key | The attester's own wallet | Approving and rejecting requests |
| `RELAYER_PRIVATE_KEY` | Web host secret | Gas balance only. It has no protocol role. |
| `PHONE_PEPPER` | Web host secret | Phone-number and bank-account privacy (see above) |
| Owner and attester keys, for ProtectedPay | As above | Settling disputed escrows: how much of a frozen payment goes back to the buyer |

None of these are in the repository. `.env*` files are ignored except the `.env.example` templates.
