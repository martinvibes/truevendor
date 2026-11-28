import Link from "next/link";

export default function NotFound() {
  return (
    <section className="space-y-4 pt-10 sm:pt-16">
      <h1 className="wide text-3xl font-extrabold text-ink-strong">Nothing here</h1>
      <p className="measure text-lg">That link doesn&apos;t lead anywhere on TrueVendor.</p>
      <Link href="/" className="inline-block font-semibold underline underline-offset-4">
        Check a seller
      </Link>
    </section>
  );
}
