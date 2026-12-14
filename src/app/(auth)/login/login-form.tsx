"use client";

import Link from "next/link";
import { useActionState, useLayoutEffect, useRef, useState } from "react";
import { loginAction, type LoginState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Field } from "@/components/ui/field";

export function LoginForm({ next, prefillEmail }: { next?: string; prefillEmail?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  // Controlled on purpose: React resets a form's uncontrolled fields when its action returns, which wiped an address typed
  // while a slow answer was on its way (and the password with it). What the person typed stays.
  const [email, setEmail] = useState(prefillEmail ?? "");
  const [password, setPassword] = useState("");
  // A thumb can be quicker than the page's script on a slow phone. Whatever was typed before React took the form over is in
  // the browser but not in state, and the first re-render would write the empty state back over it (WebKit showed this on
  // 14 Dec 2026: the address gone, the form submitted without it). So the form adopts what is in its boxes as it comes alive.
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (emailRef.current) setEmail(emailRef.current.value);
    if (passwordRef.current) setPassword(passwordRef.current.value);
  }, []);
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Email" htmlFor="email">
        <Input ref={emailRef} id="email" name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password" htmlFor="password" error={state.error}>
        <PasswordInput ref={passwordRef} id="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" className="mt-1 w-full" busy={pending} arrow={false}>{pending ? "Signing in…" : "Sign in"}</Button>
      <div className="flex flex-wrap justify-between gap-2">
        <Link href="/forgot-password" className="pill pill-quiet">Forgot password?</Link>
        <Link href="/invite" className="pill pill-quiet">I have an invite</Link>
        <Link href="/login/code" className="pill pill-quiet">Have a code?</Link>
      </div>
    </form>
  );
}
