import Link from "next/link";

export default function WorkbenchPlaceholderPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-6 py-12">
      <div className="rounded-2xl border border-zinc-200 bg-white p-8">
        <span className="inline-flex rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700">
          Phase 5 Coming Next
        </span>
        <h1 className="mt-3 text-xl font-semibold text-zinc-950">
          Annotator Workbench (/workbench)
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          The Indian labelling team workbench (queue selector, rapid label
          tagging without seeing hidden Gold flags, and instant QA Gate pass/fail
          meter feedback) will be built in Phase 5.
        </p>
        <div className="mt-5">
          <Link
            href="/client"
            className="inline-flex rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            Back to Client Portal
          </Link>
        </div>
      </div>
    </main>
  );
}
