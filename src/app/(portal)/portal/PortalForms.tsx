"use client";
import { useActionState } from "react";
import { useState } from "react";
import { portalActivateAction, portalChangePasswordAction, portalEmailAction, portalForgotAction, portalLoginAction, portalResetAction, type PortalResult } from "@/app/portal-actions";

function Msg({ r }: { r: PortalResult | null }) {
  if (!r) return null;
  return r.ok ? <p role="status" className="rounded-lg bg-[var(--f-green-soft)] px-3 py-2 text-sm font-medium text-[var(--f-green)]">{r.message}</p>
    : <p role="alert" className="rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{r.error}</p>;
}
const submit = "btn btn-primary !h-12 w-full !text-[15px]";

export function LoginForm({ base }: { base: string }) {
  const [r, act, pending] = useActionState(portalLoginAction, null);
  return (
    <form action={act} className="space-y-4">
      <label className="field">Phone number<input className="input !h-12" name="phone" type="tel" inputMode="tel" autoComplete="username" placeholder="(214) 555-0100" required /></label>
      <label className="field">Password<input className="input !h-12" name="password" type="password" autoComplete="current-password" required /></label>
      <a href={`${base}/forgot`} className="block text-[14px] font-medium text-[var(--f-red-text)] underline underline-offset-2">Forgot password?</a>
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

/** Forgot password: 1) phone number, we text a code. 2) the code and a new password. */
export function ForgotFlow({ base }: { base: string }) {
  const [phone, setPhone] = useState("");
  const [asked, setAsked] = useState(false);
  const [r1, ask, asking] = useActionState(async (p: PortalResult | null, f: FormData) => { const x = await portalForgotAction(p, f); if (x.ok) setAsked(true); return x; }, null);
  const [r2, reset, resetting] = useActionState(portalResetAction, null);
  return (
    <div className="space-y-4">
      <form action={ask} className="space-y-4">
        <label className="field">Phone number<input className="input !h-12" name="phone" type="tel" inputMode="tel" autoComplete="username" placeholder="(214) 555-0100" value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
        {!asked && <Msg r={r1} />}
        <button type="submit" className={asked ? "btn !h-11 w-full" : submit} disabled={asking}>{asking ? "Sending..." : asked ? "Send a new code" : "Text me a code"}</button>
      </form>
      {asked && (
        <form action={reset} className="space-y-4 border-t border-[var(--f-line)] pt-4">
          <Msg r={r1} />
          <input type="hidden" name="phone" value={phone} />
          <label className="field">6-digit code<input className="input !h-12 tracking-[0.3em]" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" required /></label>
          <label className="field">New password<input className="input !h-12" name="password" type="password" autoComplete="new-password" minLength={8} required /><span className="mt-1 block text-[13px] font-normal text-[var(--f-muted)]">At least 8 characters.</span></label>
          <label className="field">Type it again<input className="input !h-12" name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
          <Msg r={r2} />
          <button type="submit" className={submit} disabled={resetting}>{resetting ? "Saving..." : "Save password and sign in"}</button>
        </form>
      )}
      <p className="text-center text-[14px]"><a href={`${base}/login`} className="font-medium text-[var(--f-muted)] underline underline-offset-2">Back to sign in</a></p>
    </div>
  );
}

/** Profile: the email can be added, changed or removed. */
export function EmailForm({ email }: { email: string | null }) {
  const [editing, setEditing] = useState(false);
  const [r, act, pending] = useActionState(async (p: PortalResult | null, f: FormData) => { const x = await portalEmailAction(p, f); if (x.ok) setEditing(false); return x; }, null);
  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-3">
        <span className={email ? "break-all font-medium" : "text-[var(--f-muted)]"}>{email ?? "No email yet"}</span>
        <button type="button" className="btn btn-sm shrink-0" onClick={() => setEditing(true)}>{email ? "Edit" : "Add email"}</button>
      </div>
    );
  }
  return (
    <form action={act} className="space-y-3">
      <input className="input !h-12" name="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" defaultValue={email ?? ""} />
      <Msg r={r} />
      <div className="flex gap-2"><button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving..." : "Save"}</button><button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button></div>
    </form>
  );
}

/** Profile: the password row shows dots and opens the change form. */
export function PasswordRow() {
  const [open, setOpen] = useState(false);
  if (open) return <div><PasswordForm /><button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setOpen(false)}>Cancel</button></div>;
  return <div className="flex items-center justify-between gap-3"><span className="tracking-[0.2em]" aria-label="Password hidden">••••••••</span><button type="button" className="btn btn-sm shrink-0" onClick={() => setOpen(true)}>Change</button></div>;
}
