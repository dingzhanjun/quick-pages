import { Suspense } from "react";
import { WithAuthConfig } from "@/components/auth/auth-config";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata = { title: "Reset password · quick-page" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Reset your password</h1>
      <Suspense>
        <WithAuthConfig>
          {(config) => <ForgotPasswordForm turnstileSiteKey={config.turnstileSiteKey} />}
        </WithAuthConfig>
      </Suspense>
    </>
  );
}
