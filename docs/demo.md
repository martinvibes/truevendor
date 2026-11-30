# Demo

**Watch:** [TrueVendor: check before you pay](https://youtu.be/VD5WLrNJBRA) (3 minutes, 1080p, English subtitles).

[![TrueVendor demo video on YouTube](media/demo-video.jpg)](https://youtu.be/VD5WLrNJBRA)

## What the video shows

| Time | Chapter | What you see |
|---|---|---|
| [0:00](https://youtu.be/VD5WLrNJBRA?t=0) | One letter off | A buyer pays a copy of a real seller's page, `@martinvibes_` instead of `@martinvibez_`, and gets blocked. |
| [0:11](https://youtu.be/VD5WLrNJBRA?t=11) | The problem | Cloned pages and look-alike wallets in Nigerian social commerce, with sources. |
| [0:37](https://youtu.be/VD5WLrNJBRA?t=37) | TrueVendor, built on QIE | Why QIE: the seller's QIE ID is the identity, verdicts are read from QIE Mainnet, and a relayer pays the seller's gas. |
| [1:17](https://youtu.be/VD5WLrNJBRA?t=77) | For buyers | The live app: Close match on the copy, Match with "Pay only here" on the real page, and No match on a look-alike wallet. |
| [1:54](https://youtu.be/VD5WLrNJBRA?t=114) | For sellers | The seller dashboard and its tabs. Connecting a wallet adds QIE Mainnet; a bio code proves the page and a reviewer approves it on chain; a bank account goes on chain only as a salted hash and a masked label. |
| [2:15](https://youtu.be/VD5WLrNJBRA?t=135) | Receipts and Protected Pay | A delivery receipt the buyer confirms, and QUSDC held by ProtectedPay until delivery. |
| [2:31](https://youtu.be/VD5WLrNJBRA?t=151) | Open API | One request to `/api/v1/check` returns the verdict the app shows. |
| [2:42](https://youtu.be/VD5WLrNJBRA?t=162) | Live on QIE Mainnet | Five verified contracts, 447 tests, and the first verified seller. |

Scenes whose browser bar reads `tvendor.vercel.app` are the live app on QIE Mainnet. Scenes whose bar reads
`localhost · QIE Mainnet fork` were recorded against a local fork of QIE Mainnet, with the same contracts and the same app
code: the bio-code approval, the Moniepoint payout, the delivery receipt and Protected Pay.

## Try it yourself (about 3 minutes)

Buyers need no wallet. Use a phone-width window for the buyer steps, since buyers are on phones.

1. **The copy.** Open [`?q=@martinvibes_`](https://tvendor.vercel.app/?q=%40martinvibes_). **Close match**: the page
   shows the one character that differs and names the real seller, `japxx006.qie`.
2. **The real page.** Open [`?q=@martinvibez_`](https://tvendor.vercel.app/?q=%40martinvibez_). **Match**, with "Pay
   only here": the payout details come live from the seller's records on QIE Mainnet.
3. **A look-alike wallet.** Check the real handle against a wallet that starts and ends like the seller's:
   [`@martinvibez_` + `0x00bcaeca…cb0D`](https://tvendor.vercel.app/?q=%40martinvibez_&payee=0x00bcaeca9b5ff0a7c2ef019282fe248f5c41cb0D).
   **No match**: it copies the first and last characters of the seller's address, and the page shows the one to pay.
4. **The seller's pass.** Open [`/v/japxx006.qie`](https://tvendor.vercel.app/v/japxx006.qie): verified pages, who
   verified them and when, and a record that only confirmed deliveries can raise.
5. **The seller side.** Open [`/sell`](https://tvendor.vercel.app/sell) and connect a wallet. QIE Mainnet is added to
   it for you. The tabs are Pages (prove a page with a bio code), Receipts, Deliveries and Payouts (where buyers should pay).
   Registering needs a QIE ID that the wallet owns; after that the seller only signs and the relayer pays the gas.
6. **For builders.** Run the same check from a terminal. The app renders exactly this JSON.

   ```sh
   curl "https://tvendor.vercel.app/api/v1/check?q=@martinvibes_"
   ```

7. **The proof.** Every registration, review and approval behind `japxx006.qie` is a transaction you can open on the
   QIE explorer. See [Mainnet proof](../README.md#mainnet-proof).
