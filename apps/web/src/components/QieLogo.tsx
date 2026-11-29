import Image from "next/image";

/** Official QIE ecosystem logos, from qie.digital. */
const LOGOS = {
  qie: { src: "/brand/qie.png", alt: "QIE" },
  "qie-id": { src: "/brand/qie-id.png", alt: "QIE ID" },
  qiedex: { src: "/brand/qiedex.png", alt: "QIEDEX" },
  "qie-wallet": { src: "/brand/qie-wallet.png", alt: "QIE Wallet" },
  qusdc: { src: "/brand/qusdc.png", alt: "QUSDC" },
} as const;

export type QieProduct = keyof typeof LOGOS;

/** Decorative by default: pass `label` when no text names the product beside it. */
export function QieLogo({
  name,
  size = 20,
  label = false,
  className = "",
}: {
  name: QieProduct;
  size?: number;
  label?: boolean;
  className?: string;
}) {
  const logo = LOGOS[name];
  return (
    <Image
      src={logo.src}
      alt={label ? logo.alt : ""}
      width={size}
      height={size}
      className={`inline-block shrink-0 rounded-[22%] object-contain ${className}`}
    />
  );
}
