// Quiet skeleton while a financing page loads (no full-screen overlay).
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-6">
      <div className="f-skel h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="f-card p-5"><div className="f-skel h-4 w-24" /><div className="f-skel mt-4 h-8 w-32" /></div>)}</div>
      <div className="f-card p-5"><div className="f-skel h-4 w-40" /><div className="f-skel mt-4 h-56 w-full" /></div>
    </div>
  );
}
