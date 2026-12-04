export default function Loading() {
  return (
    <div className="pt-8" role="status" aria-label="Loading">
      <div className="h-10 w-72 max-w-full animate-pulse rounded bg-raised" />
      <div className="mt-4 h-4 w-96 max-w-full animate-pulse rounded bg-raised" />
      <div className="card mt-8 h-64 animate-pulse" />
    </div>
  );
}
