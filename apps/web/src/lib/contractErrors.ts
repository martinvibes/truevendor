import { BaseError, ContractFunctionRevertedError } from "viem";

/** Contract errors written for the people who trigger them. */
export const FRIENDLY_ERRORS: Record<string, string> = {
  NameNotOwned: "That QIE ID doesn't point to your wallet. Update its EVM address in the QIE app first.",
  InvalidQieName: "That isn't a valid QIE ID.",
  NotRegistered: "Register your QIE ID with TrueVendor first.",
  InvalidHandle: "That username isn't valid for this platform.",
  InvalidSubject: "That channel couldn't be read. Try again.",
  SubjectBoundToOtherVendor: "Another verified seller already holds this page.",
  RequestNotPending: "This request was already decided.",
  NotAttester: "This wallet isn't an attester.",
  UnknownRequest: "That request doesn't exist.",
  InvalidExpiry: "Pick an expiry within the next 365 days.",
  NotRequestOwner: "Only the seller who made this request can cancel it.",
  RequestAlreadyPending: "This page is already waiting for review.",
  BindingNotActive: "This page isn't verified any more.",
  NotAuthorizedToRevoke: "You can't remove this page.",
  ReasonTooLong: "Keep the reason under 280 characters.",
  ReceiptExpired: "This receipt link has expired. Ask the seller for a new one.",
  VendorNotRegistered: "The seller isn't registered on TrueVendor.",
  SelfTrade: "Seller and buyer can't be the same wallet.",
  InvalidVendorSignature: "The seller's signature on this receipt is invalid.",
  InvalidBuyerSignature: "Your signature doesn't match the buyer on this receipt.",
  OrderAlreadyRecorded: "This delivery is already recorded.",
  NotBuyer: "Only the buyer can do this.",
  NotVendor: "Only the seller can do this.",
  DisputeWindowClosed: "Disputes close 60 days after delivery.",
  DisputeAlreadyOpened: "A dispute is already open for this delivery.",
  NoOpenDispute: "This dispute isn't open any more.",
  TextTooLong: "Keep it under 280 characters.",
  EmptyText: "Write something first.",
};

/** Extracts the contract error name from a viem error, if there is one. */
export function revertReason(error: unknown): { name: string; message: string } | null {
  if (!(error instanceof BaseError)) return null;
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (reverted instanceof ContractFunctionRevertedError) {
    const name = reverted.data?.errorName ?? reverted.reason ?? "Reverted";
    return { name, message: FRIENDLY_ERRORS[name] ?? `The transaction would fail (${name}).` };
  }
  return null;
}
