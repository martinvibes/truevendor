/** ABIs of QIE's own QIE ID contracts on QIE Mainnet (not part of this repository). */

export const qieNameMetadataAbi = [
  {
    type: "function",
    name: "resolveMetadata",
    stateMutability: "view",
    inputs: [
      { name: "name", type: "string" },
      { name: "key", type: "string" },
    ],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

export const qieReverseResolverAbi = [
  {
    type: "function",
    name: "resolve",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "string" }],
  },
] as const;
