import { Suspense } from "react";
import { WithAuthConfig } from "@/components/auth/auth-config";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata = { title: "Create account · levrapage" };

export default function SignUpPage() {
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <Suspense>
        <WithAuthConfig>{(config) => <SignUpForm {...config} />}</WithAuthConfig>
      </Suspense>
    </>
  );
}
