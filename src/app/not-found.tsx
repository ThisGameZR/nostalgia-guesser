import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-16 max-w-lg p-8 text-center">
      <p className="tabular text-sm text-muted">Error 404</p>
      <h1 className="mt-1 text-3xl font-semibold">Nothing filed under that name.</h1>
      <p className="mt-3 text-sm text-muted">The page you wanted is not in the archive.</p>
      <Link
        href="/"
        className="btn-solid mt-6 inline-flex min-h-11 items-center rounded-md px-4 py-2.5 text-sm font-semibold"
      >
        Back to today&apos;s puzzle
      </Link>
    </div>
  );
}
