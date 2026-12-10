import { Suspense } from "react";
import { WithAuthConfig } from "@/components/auth/auth-config";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata = { title: "Sign in · levrapage" };

export default function SignInPage() {
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <Suspense>
        <WithAuthConfig>{(config) => <SignInForm {...config} />}</WithAuthConfig>
      </Suspense>
    </>
  );
}
