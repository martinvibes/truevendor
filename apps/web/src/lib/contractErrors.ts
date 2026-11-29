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
  // Bank accounts
  InvalidPayeeAccount: "That account couldn't be read. Enter the 10-digit number again.",
  InvalidPayeeDisplay: "That account label is too long. Keep it under 48 characters.",
  PayeeAccountExists: "This account is already on your profile.",
  UnknownPayeeAccount: "That account isn't on your profile any more.",
  TooManyPayeeAccounts: "You can list up to 10 bank accounts. Remove one first.",
  // ProtectedPay
  FundingPaused: "ProtectedPay isn't taking new payments right now. Try again later.",
  BuyerMismatch: "This payment link was made for a different buyer wallet.",
  UnsupportedCurrency: "ProtectedPay only holds QUSDC. Ask the seller for a QUSDC payment link.",
  ZeroAmount: "This payment link has no amount. Ask the seller for a new one.",
  EscrowExists: "This order is already paid into ProtectedPay.",
  UnknownEscrow: "This order hasn't been paid into ProtectedPay.",
  EscrowNotOpen: "This payment has already been released or refunded.",
  EscrowNotDisputed: "There's no open dispute on this payment.",
  EscrowDisputed: "This payment is frozen by a dispute until it's resolved.",
  NotResolver: "Only a TrueVendor reviewer can settle disputes.",
  ProtectionWindowClosed: "The protection window has closed, so this payment can't be disputed any more.",
  ReleaseNotDue: "The buyer's protection window is still open. You can claim once it ends.",
  RefundExceedsAmount: "You can't refund more than the payment.",
  InvalidPrice: "The QIE price feed isn't usable right now. Pay in QUSDC instead.",
  StalePrice: "The QIE price feed is out of date, so paying in QIE is paused. Pay in QUSDC instead.",
  NoLiquidity: "QIEDEX can't fill this amount right now. Pay in QUSDC instead.",
  PriceAboveOracle: "QIEDEX is charging more than the fair QIE price for this order. Pay in QUSDC instead.",
  InsufficientQie: "The QIE price moved. Try again; any QIE not needed is refunded.",
  SwapShortfall: "The swap on QIEDEX came up short. Try again or pay in QUSDC.",
  UnexpectedQie: "ProtectedPay doesn't accept QIE sent directly.",
  // QUSDC
  ERC20InsufficientAllowance: "Approve ProtectedPay to take the QUSDC first.",
  ERC20InsufficientBalance: "Your wallet doesn't hold enough QUSDC for this order.",
  SafeERC20FailedOperation: "The QUSDC transfer failed. Check your balance and try again.",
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
