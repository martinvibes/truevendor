import type { Address } from "viem";

/** QIE ID metadata contracts on QIE Mainnet, highest lookup priority first (free, then premium). */
export const QIE_ID_METADATA_CONTRACTS = [
  "0x8777d01d509D0eA71FB38F88F79867da558d5018",
  "0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED",
] as const satisfies readonly Address[];

/**
 * QIE ID reverse resolver (address → default name). Anyone can set any name as their default,
 * so a reverse result is only trusted after forward verification.
 */
export const QIE_ID_REVERSE_RESOLVER: Address = "0x76ec8ed377cC0d36D1B48027ac7892Ec6799171E";

/** Addresses of a TrueVendor deployment (see `contracts/deployments/<chainId>.json`). */
export interface TrueVendorDeployment {
  chainId: number;
  startBlock: number;
  forwarder: Address;
  qieIdAdapter: Address;
  registry: Address;
  tradeLog: Address;
}

/** Validates a deployment record, e.g. one loaded from environment variables. */
export function parseDeployment(value: Partial<Record<keyof TrueVendorDeployment, unknown>>): TrueVendorDeployment {
  const address = (field: keyof TrueVendorDeployment): Address => {
    const v = value[field];
    if (typeof v !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(v)) {
      throw new Error(`TrueVendor deployment is missing a valid "${field}" address`);
    }
    return v as Address;
  };
  return {
    chainId: Number(value.chainId ?? 1990),
    startBlock: Number(value.startBlock ?? 0),
    forwarder: address("forwarder"),
    qieIdAdapter: address("qieIdAdapter"),
    registry: address("registry"),
    tradeLog: address("tradeLog"),
  };
}
