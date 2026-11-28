import { qieMainnet } from "@truevendor/core";
// `injected` from the core entry: "wagmi/connectors" drags in every vendor SDK.
import { createConfig, fallback, http, injected } from "wagmi";

import { rpcUrls } from "./config";

/**
 * Wallets announce themselves via EIP-6963 (QIE Wallet, MetaMask, …), so each appears as its
 * own connector; `injected()` covers older wallets that only set `window.ethereum`.
 */
export const wagmiConfig = createConfig({
  chains: [qieMainnet],
  connectors: [injected()],
  transports: { [qieMainnet.id]: fallback(rpcUrls.map((url) => http(url, { batch: true }))) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
