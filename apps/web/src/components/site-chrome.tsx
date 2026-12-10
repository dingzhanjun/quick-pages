import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { primaryActionColors } from "@/components/ui";
import { getSession } from "@/lib/session";

// The intro page (apps/landing). Fixed rather than an env var: the layout is prerendered at build time.
const LANDING_URL = "https://levrapage.com";

function Brand() {
  return (
    // The logo goes to the intro page (apps/landing), not the app's own home page.
    <a
      href={LANDING_URL}
      className="inline-flex items-center gap-2 text-lg font-bold tracking-tight"
    >
      {/* Light tile in dark mode: the logo's navy would vanish on the dark background. */}
      <Image
        src="/logo.png"
        alt=""
        width={106}
        height={108}
        priority
        unoptimized
        className="h-9 w-auto rounded-md p-0.5 dark:bg-neutral-100"
      />
      levrapage
    </a>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-4 py-3">
        <Brand />
        <nav aria-label="Account" className="flex items-center gap-4 text-sm font-medium">
          <Suspense fallback={null}>
            <AccountNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function AccountNav() {
  const session = await getSession();
  if (!session) {
    return (
      <>
        <Link href="/sign-in" className="hover:underline">
          Sign in
        </Link>
        <Link href="/sign-up" className={`rounded-md px-4 py-2 ${primaryActionColors}`}>
          Create account
        </Link>
      </>
    );
  }
  return (
    <>
      <Link href="/dashboard" className="hover:underline">
        Your pages
      </Link>
      {session.user.isAdmin && (
        <Link href="/admin" className="hover:underline">
          Admin
        </Link>
      )}
      <SignOutButton />
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8 text-sm text-neutral-600 sm:flex-row sm:items-center sm:justify-between dark:text-neutral-400">
        <p>Publish a static website at its own address.</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <a href={LANDING_URL} className="hover:underline">
            About levrapage
          </a>
          <Link href="/report" className="hover:underline">
            Report a page
          </Link>
        </nav>
      </div>
    </footer>
  );
}
