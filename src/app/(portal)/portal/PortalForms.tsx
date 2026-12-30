"use client";
import { useActionState } from "react";
import { portalActivateAction, portalChangePasswordAction, portalLoginAction, type PortalResult } from "@/app/portal-actions";

function Msg({ r }: { r: PortalResult | null }) {
  if (!r) return null;
  return r.ok ? <p role="status" className="rounded-lg bg-[var(--f-green-soft)] px-3 py-2 text-sm font-medium text-[var(--f-green)]">{r.message}</p>
    : <p role="alert" className="rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{r.error}</p>;
}
const submit = "btn btn-primary !h-12 w-full !text-[15px]";

export function LoginForm() {
  const [r, act, pending] = useActionState(portalLoginAction, null);
  return (
    <form action={act} className="space-y-4">
      <label className="field">Phone number<input className="input !h-12" name="phone" type="tel" inputMode="tel" autoComplete="username" placeholder="(214) 555-0100" required /></label>
      <label className="field">Password<input className="input !h-12" name="password" type="password" autoComplete="current-password" required /></label>
      <Msg r={r} />
      <button type="submit" className={submit} disabled={pending}>{pending ? "Signing in..." : "Sign in"}</button>
    </form>
  );
}

export function ActivateForm({ token }: { token: string }) {
  const [r, act, pending] = useActionState(portalActivateAction.bind(null, token), null);
  return (
    <form action={act} className="space-y-4">
      <label className="field">Create a password<input className="input !h-12" name="password" type="password" autoComplete="new-password" minLength={8} required /><span className="mt-1 block text-[13px] font-normal text-[var(--f-muted)]">At least 8 characters.</span></label>
      <label className="field">Type it again<input className="input !h-12" name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
      <Msg r={r} />
      <button type="submit" className={submit} disabled={pending}>{pending ? "Saving..." : "Create password and sign in"}</button>
    </form>
  );
}

export function PasswordForm() {
  const [r, act, pending] = useActionState(portalChangePasswordAction, null);
  return (
    <form action={act} className="space-y-4">
      <label className="field">Current password<input className="input !h-12" name="current" type="password" autoComplete="current-password" required /></label>
      <label className="field">New password<input className="input !h-12" name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label className="field">New password again<input className="input !h-12" name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
      <Msg r={r} />
      <button type="submit" className="btn !h-12 w-full" disabled={pending}>{pending ? "Saving..." : "Change password"}</button>
    </form>
  );
}
