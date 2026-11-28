import type { Address, Hex } from "viem";

/**
 * Gas sponsorship via OpenZeppelin's ERC2771Forwarder: the user signs a `ForwardRequest`,
 * a relayer submits it, and the registry sees the user as `msg.sender`. Sellers never need
 * to hold QIE to get verified.
 */

/** Must match the name passed to `new ERC2771Forwarder(...)` in `Deploy.s.sol`. */
export const FORWARDER_NAME = "TrueVendorForwarder";

export const FORWARD_REQUEST_TYPES = {
  ForwardRequest: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "gas", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint48" },
    { name: "data", type: "bytes" },
  ],
} as const;

export interface ForwardRequestMessage {
  from: Address;
  to: Address;
  value: bigint;
  gas: bigint;
  nonce: bigint;
  /** Unix seconds. */
  deadline: number;
  data: Hex;
}

export function forwardRequestTypedData(chainId: number, forwarder: Address, message: ForwardRequestMessage) {
  return {
    domain: { name: FORWARDER_NAME, version: "1", chainId, verifyingContract: forwarder },
    types: FORWARD_REQUEST_TYPES,
    primaryType: "ForwardRequest",
    message,
  } as const;
}

/** Signed request in the shape `ERC2771Forwarder.execute` takes (`nonce` is implicit). */
export interface ForwardRequestData {
  from: Address;
  to: Address;
  value: bigint;
  gas: bigint;
  deadline: number;
  data: Hex;
  signature: Hex;
}
