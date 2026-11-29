/** The seller pass while QIE Mainnet answers: the same shapes, without the data. */
export default function Loading() {
  return (
    <div className="wrap py-10 sm:py-14" aria-busy="true" aria-label="Loading the seller">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-x-12 lg:gap-y-8">
        <div className="flex flex-col items-center gap-5 sm:flex-row lg:col-start-1">
          <span className="skeleton size-[104px] shrink-0 rounded-full" />
          <span className="w-full max-w-md space-y-3">
            <span className="skeleton mx-auto block h-12 w-4/5 sm:mx-0" />
            <span className="skeleton mx-auto block h-4 w-3/5 sm:mx-0" />
          </span>
        </div>
        <div className="space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <span className="skeleton block h-64 w-full rounded-panel" />
          <span className="skeleton block h-16 w-full rounded-[14px]" />
        </div>
        <div className="space-y-6 lg:col-start-1">
          <span className="skeleton block h-44 w-full rounded-panel" />
          <span className="skeleton block h-40 w-full rounded-panel" />
        </div>
      </div>
    </div>
  );
}
