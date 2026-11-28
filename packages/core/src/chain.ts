import { defineChain } from "viem";

/** QIE Mainnet RPC endpoints. They are interchangeable; clients should fail over between them. */
export const QIE_RPC_URLS = [
  "https://rpc1mainnet.qie.digital",
  "https://rpc2mainnet.qie.digital",
  "https://rpc3mainnet.qie.digital",
  "https://rpc4mainnet.qie.digital",
  "https://rpc5mainnet.qie.digital",
] as const;

export const QIE_EXPLORER_URL = "https://mainnet.qie.digital";

/**
 * QIE Mainnet. An Evmos-derived Cosmos SDK chain with a Shanghai-era EVM, ~3.6 s blocks and
 * single-block BFT finality — one confirmation is final.
 */
export const qieMainnet = defineChain({
  id: 1990,
  name: "QIE Mainnet",
  nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 },
  rpcUrls: {
    default: { http: [...QIE_RPC_URLS] },
  },
  blockExplorers: {
    default: { name: "QIE Explorer", url: QIE_EXPLORER_URL },
  },
});

export const explorerAddressUrl = (address: string) => `${QIE_EXPLORER_URL}/address/${address}`;
export const explorerTxUrl = (hash: string) => `${QIE_EXPLORER_URL}/tx/${hash}`;
