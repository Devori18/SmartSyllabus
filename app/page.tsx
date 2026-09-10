import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <section className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-8 sm:px-10">
        <nav className="flex items-center justify-between">
          <span className="text-lg font-semibold tracking-tight">SmartSyllabus</span>
          <Link href="/login" className="text-sm text-slate-300 transition hover:text-white">
            Sign in
          </Link>
        </nav>
        <div className="max-w-3xl py-20">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
            Your syllabus, in motion
          </p>
          <h1 className="max-w-3xl text-5xl font-semibold leading-tight tracking-tight sm:text-7xl">
            Study with a plan you can actually keep.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
            SmartSyllabus turns a pasted or uploaded syllabus into daily study sessions, progress you can see, and a calendar you can trust.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/register" className="rounded-md bg-cyan-300 px-5 py-3 text-center font-semibold text-slate-950 transition hover:bg-cyan-200">
              Start planning
            </Link>
            <Link href="/login" className="rounded-md border border-slate-700 px-5 py-3 text-center font-semibold text-white transition hover:border-slate-500">
              I already have an account
            </Link>
          </div>
        </div>
        <div className="grid gap-4 border-t border-slate-800 py-8 text-sm text-slate-400 sm:grid-cols-3">
          <p><span className="text-white">01</span> Parse your syllabus with AI</p>
          <p><span className="text-white">02</span> Follow focused daily sessions</p>
          <p><span className="text-white">03</span> Export the plan to your calendar</p>
        </div>
      </section>
    </main>
  );
}
