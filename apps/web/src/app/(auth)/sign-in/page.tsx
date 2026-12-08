import { Suspense } from "react";
import { WithAuthConfig } from "@/components/auth/auth-config";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata = { title: "Sign in · quick-page" };

export default function SignInPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <Suspense>
        <WithAuthConfig>{(config) => <SignInForm {...config} />}</WithAuthConfig>
      </Suspense>
    </>
  );
}
