# Demo script (about 3 minutes)

Use a phone-width browser window for the buyer scenes, since buyers are on phones. Before recording, verify one seller with an Instagram handle, a TRON payout record on their QIE ID, and at least one co-signed delivery.

## 1. The scam (20 s)

Show two Instagram profiles side by side: `@ada.fashion` and the clone `@ada_fashion`, with the same photos. "One of these is real. The clone wants ₦25,000 up front, in USDT on TRON."

## 2. Buyer checks the clone (30 s)

On the home page, paste `instagram.com/ada_fashion`.

- **Close match.** The verdict band reveals the character difference against `@ada.fashion` and names the real seller, `ada.qie`.
- Point out "What we know": the QIE ID is confirmed live on QIE Mainnet, there are co-signed deliveries from distinct buyers, and the seller proved control of their pages.

## 3. Buyer checks the payment details (30 s)

Tap "Also check the payment details they sent". Paste the real handle and the TRON address the clone sent, then **Confirm payee**.

- **No match. Look-alike of ada.qie's address.** It copies the first and last characters.
- Swap in the real TRON address: **Match**, read from `ada.qie`'s QIE ID record on QIE Mainnet. "The money moves on TRON. QIE is where it gets verified."

## 4. Seller onboarding, gasless (45 s)

Open `/sell` and connect QIE Wallet.

- Register `ada.qie`. The registry checks on-chain that the name resolves to this wallet. The wallet only asks for a signature; TrueVendor pays the fee.
- Add TikTok `@ada.fashion` and show the bio code `TV-XXXXXX`. "It's derived from this wallet, so a copycat can't reuse it."
- Switch to `/attest`: paste the bio, see "Found TV-XXXXXX", then approve. Back on the checker, the TikTok link now matches.

## 5. Delivery receipt (30 s)

From `/sell`, create a receipt for the buyer and send it on WhatsApp. On the buyer's phone, open `/r/…`, check the seller, the order and the amount, then tap **I received it. Confirm delivery**. The seller's record goes up by one, co-signed by both sides, and you can open the transaction on the QIE explorer. If something had gone wrong, the buyer could report it from the same page; the seller sees it on their dashboard and replies in public.

## 6. For builders (15 s)

`curl …/api/v1/check?q=@ada_fashion`. The same JSON drives the UI. Show `/developers` and the verified contracts on the explorer.

## Close (10 s)

"Check before you pay. Built on QIE ID, live on QIE Mainnet, free for buyers and gasless for sellers."
