import Link from "next/link";

import { Stamp } from "@/components/Stamp";

export default function NotFound() {
  return (
    <div className="wrap-narrow flex flex-col items-center py-16 text-center sm:py-24">
      <Stamp status="unverified" size={132} />
      <h1 className="display pressed mt-8 text-[clamp(2rem,6vw,3rem)] leading-[1.04]">Nothing here.</h1>
      <p className="mt-3 text-ink-soft">That link doesn&apos;t lead anywhere on TrueVendor.</p>
      <Link href="/" className="btn btn-primary mt-8">
        Check a seller
      </Link>
    </div>
  );
}
