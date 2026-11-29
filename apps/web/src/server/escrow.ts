import "server-only";

import { ProtectedPayReader } from "@truevendor/core";

import { deployment } from "@/lib/config";

import { publicClient } from "./chain";

let reader: ProtectedPayReader | null | undefined;

/** Reader for this deployment's ProtectedPay escrow, or `null` when it has none. */
export function protectedPayReader(): ProtectedPayReader | null {
  if (reader === undefined) {
    reader = deployment?.protectedPay ? new ProtectedPayReader(publicClient, deployment.protectedPay) : null;
  }
  return reader;
}
