"use client";

import { useState } from "react";

/**
 * Turnstile token state plus the header Better Auth's captcha plugin expects. With no site key
 * (Turnstile turned off) the form is always ready and no header is sent.
 */
export function useCaptcha(siteKey: string | null) {
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  return {
    siteKey,
    token,
    setToken,
    resetKey,
    /** True when the form may be submitted. */
    ready: !siteKey || Boolean(token),
    /** Tokens are single-use; call after every submit. */
    reset: () => setResetKey((k) => k + 1),
    headers: (): Record<string, string> => (token ? { "x-captcha-response": token } : {}),
  };
}
