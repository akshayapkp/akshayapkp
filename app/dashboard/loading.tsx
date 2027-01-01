/* Staff route loading: skeleton shimmer (never a blocking loader).
   Shown by Next while a dashboard/tool route segment loads.
   Animation Off / reduced motion stills the shimmer via
   app/animation-upgrade.css. */
export default function DashboardLoading() {
  return (
    <main
      className="flex h-[100dvh] items-center justify-center bg-slate-100 dark:bg-slate-950"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="anim-tool-opening w-[min(880px,92vw)]">
        <div className="anim-skeleton mb-4 h-10 w-1/3" />
        <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="anim-skeleton h-24" />
          <div className="anim-skeleton h-24" />
          <div className="anim-skeleton h-24" />
          <div className="anim-skeleton h-24" />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="anim-skeleton h-44 lg:col-span-2" />
          <div className="anim-skeleton h-44" />
        </div>
      </div>
    </main>
  );
}
