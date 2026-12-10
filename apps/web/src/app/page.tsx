import Link from "next/link";
import { primaryActionColors } from "@/components/ui";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="text-3xl font-semibold">Putting your page online has never been easier</h1>
      <p>Upload a ZIP of a static website and publish it at go.levrapage.com.</p>
      <div className="flex gap-3">
        <Link
          href="/sign-up"
          className={`rounded-md px-4 py-2 text-sm font-medium ${primaryActionColors}`}
        >
          Create an account
        </Link>
        <Link
          href="/sign-in"
          className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium dark:border-neutral-700"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
