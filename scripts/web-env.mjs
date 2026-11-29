#!/usr/bin/env node
// Prints the web app's public environment for a deployment, ready to paste into the host
// (e.g. Vercel). Secrets (RELAYER_PRIVATE_KEY, PHONE_PEPPER) are never read or printed.
// Usage: node scripts/web-env.mjs [contracts/deployments/1990.json]
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] ?? join(root, "contracts", "deployments", "1990.json");
if (!existsSync(file)) {
  console.error(`${file} not found. Deploy first: see "Deploy to QIE Mainnet" in README.md.`);
  process.exit(1);
}
const deployment = JSON.parse(readFileSync(file, "utf8"));

const required = ["chainId", "forwarder", "qieIdAdapter", "registry", "tradeLog", "protectedPay", "startBlock"];
const missing = required.filter((key) => deployment[key] === undefined);
if (missing.length) {
  console.error(`${file} is missing: ${missing.join(", ")}`);
  process.exit(1);
}
if (deployment.chainId !== 1990) console.error(`Warning: chainId is ${deployment.chainId}, not QIE Mainnet (1990).`);

console.log(
  [
    `NEXT_PUBLIC_FORWARDER=${deployment.forwarder}`,
    `NEXT_PUBLIC_QIE_ID_ADAPTER=${deployment.qieIdAdapter}`,
    `NEXT_PUBLIC_REGISTRY=${deployment.registry}`,
    `NEXT_PUBLIC_TRADE_LOG=${deployment.tradeLog}`,
    `NEXT_PUBLIC_PROTECTED_PAY=${deployment.protectedPay}`,
    `NEXT_PUBLIC_START_BLOCK=${deployment.startBlock}`,
  ].join("\n"),
);
