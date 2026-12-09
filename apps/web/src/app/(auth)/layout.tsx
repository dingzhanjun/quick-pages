import Image from "next/image";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-16">
      {/* Light tile in dark mode: the logo's navy would vanish on the dark background. */}
      <Image
        src="/logo.png"
        alt="levrapage"
        width={106}
        height={108}
        priority
        unoptimized
        className="h-16 w-auto self-center rounded-xl p-1 dark:bg-neutral-100"
      />
      {children}
    </main>
  );
}
