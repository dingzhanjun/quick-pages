"use client";

import { Button } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export function GoogleButton() {
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/dashboard" })}
    >
      Continue with Google
    </Button>
  );
}
