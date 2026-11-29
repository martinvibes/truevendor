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

/** QUSDC on QIE Mainnet: the stablecoin ProtectedPay holds and settles in. No EIP-2612 permit. */
export const QUSDC_ADDRESS: Address = "0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5";
export const QUSDC_DECIMALS = 6;
/** QIEDEX's Uniswap-V2 router, used to swap native QIE for QUSDC. */
export const QIEDEX_ROUTER: Address = "0x08cd2e72e156D8563B4351eb4065C262A9f553Ef";
/** Wrapped QIE (`QIEDEX_ROUTER.WETH()`). */
export const WQIE_ADDRESS: Address = "0x0087904D95BEe9E5F24dc8852804b547981A9139";
/** QIE Oracle's QIE/USD feed (Chainlink AggregatorV3, 8 decimals, updates on deviation). */
export const QIE_USD_ORACLE: Address = "0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17";

/** Addresses of a TrueVendor deployment (see `contracts/deployments/<chainId>.json`). */
export interface TrueVendorDeployment {
  chainId: number;
  startBlock: number;
  forwarder: Address;
  qieIdAdapter: Address;
  registry: Address;
  tradeLog: Address;
  /** ProtectedPay escrow; absent on deployments without buyer protection. */
  protectedPay?: Address;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** Validates a deployment record, e.g. one loaded from environment variables. */
export function parseDeployment(value: Partial<Record<keyof TrueVendorDeployment, unknown>>): TrueVendorDeployment {
  const address = (field: keyof TrueVendorDeployment): Address => {
    const v = value[field];
    if (typeof v !== "string" || !ADDRESS.test(v)) {
      throw new Error(`TrueVendor deployment is missing a valid "${field}" address`);
    }
    return v as Address;
  };
  const deployment: TrueVendorDeployment = {
    chainId: Number(value.chainId ?? 1990),
    startBlock: Number(value.startBlock ?? 0),
    forwarder: address("forwarder"),
    qieIdAdapter: address("qieIdAdapter"),
    registry: address("registry"),
    tradeLog: address("tradeLog"),
  };
  // Optional: unset or empty means this deployment has no ProtectedPay.
  if (value.protectedPay !== undefined && value.protectedPay !== null && value.protectedPay !== "") {
    deployment.protectedPay = address("protectedPay");
  }
  return deployment;
}
