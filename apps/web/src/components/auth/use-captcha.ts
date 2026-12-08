"use client";

import { useState } from "react";

/** Turnstile token state plus the header Better Auth's captcha plugin expects. */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  return {
    token,
    setToken,
    resetKey,
    /** Tokens are single-use; call after every submit. */
    reset: () => setResetKey((k) => k + 1),
    headers: () => ({ "x-captcha-response": token ?? "" }),
  };
}
