"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { sendMagicLink, verifyCode, type CodeState, type MagicLinkState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import type { MagicLinkFailure } from "@/lib/auth/magic-link-error";
import type { CodeFailure } from "@/lib/auth/otp-code";

type Labels = {
  email: string;
  send: string;
  errors: Record<MagicLinkFailure, string>;
  codeSentTo: string;
  codeLabel: string;
  codeHint: string;
  verify: string;
  verifying: string;
  orLink: string;
  resend: string;
  resendIn: string;
  resent: string;
  changeEmail: string;
  codeErrors: Record<CodeFailure, string>;
};

const RESEND_WAIT_S = 60; // Supabase refuses a second email to the same address within 60 seconds.

export function LoginForm({ labels }: { labels: Labels }) {
  const [sendState, sendAction, sending] = useActionState<MagicLinkState, FormData>(sendMagicLink, { status: "idle" });
  const [codeState, codeAction, verifying] = useActionState<CodeState, FormData>(verifyCode, { status: "idle" });
  const [codeEmail, setCodeEmail] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [sends, setSends] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [code, setCode] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const codeForm = useRef<HTMLFormElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  // A fresh "sent" answer opens (or keeps) the code step and restarts the resend timer.
  useEffect(() => {
    if (sendState.status !== "sent") return;
    setCodeEmail(sendState.email);
    setEditing(false);
    setCode("");
    setSends((n) => n + 1);
    const t = Date.now();
    setNow(t);
    setResendAt(t + RESEND_WAIT_S * 1000);
    codeInput.current?.focus();
  }, [sendState]);

  useEffect(() => {
    if (resendAt <= now) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [resendAt, now]);

  const sendError = sendState.status === "error" ? labels.errors[sendState.reason] : null;

  if (!codeEmail || editing) {
    return (
      <form action={sendAction} className="grid gap-4">
        <div>
          <Label htmlFor="email">{labels.email}</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" defaultValue={codeEmail ?? ""} />
        </div>
        {sendError && <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">{sendError}</p>}
        <Button type="submit" disabled={sending}>{labels.send}</Button>
      </form>
    );
  }

  const waitS = Math.max(0, Math.ceil((resendAt - now) / 1000));
  // An error belongs to the code that was sent; typing a new code or getting a new email clears it.
  const codeError = codeState.status === "error" && code === submitted ? labels.codeErrors[codeState.reason] : null;

  function onCodeChange(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    setCode(digits);
    // Six digits is a whole code: sign in without making the owner find the button.
    if (digits.length === 6 && !verifying) queueMicrotask(() => codeForm.current?.requestSubmit());
  }

  return (
    <div className="grid gap-4">
      <p className="text-[14.5px]">
        {labels.codeSentTo.split("{email}")[0]}
        <strong className="[overflow-wrap:anywhere]">{codeEmail}</strong>
        {labels.codeSentTo.split("{email}")[1]}
      </p>
      <form ref={codeForm} action={codeAction} onSubmit={() => setSubmitted(code)} className="grid gap-3">
        <input type="hidden" name="email" value={codeEmail} />
        <div>
          <Label htmlFor="code">{labels.codeLabel}</Label>
          <Input
            ref={codeInput}
            id="code"
            name="code"
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={10}
            required
            autoFocus
            aria-describedby="code-hint"
            aria-invalid={codeError ? true : undefined}
            className="h-[52px] text-center font-mono text-[24px] font-bold tracking-[0.4em]"
          />
          <p id="code-hint" className="mt-1.5 text-[12.5px] text-muted-foreground">{labels.codeHint}</p>
        </div>
        {codeError && <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">{codeError}</p>}
        <Button type="submit" disabled={verifying || code.length < 6}>{verifying ? labels.verifying : labels.verify}</Button>
      </form>
      <p className="text-[13px] text-muted-foreground">{labels.orLink}</p>
      {sendError && <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">{sendError}</p>}
      {!sendError && sends > 1 && waitS > 0 && <p role="status" className="text-[13px] font-semibold text-accent-ink">{labels.resent}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <form action={sendAction}>
          <input type="hidden" name="email" value={codeEmail} />
          <Button type="submit" variant="link" disabled={sending || waitS > 0} className="disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:no-underline">
            {waitS > 0 ? labels.resendIn.replace("{s}", String(waitS)) : labels.resend}
          </Button>
        </form>
        <Button type="button" variant="link" onClick={() => setEditing(true)}>{labels.changeEmail}</Button>
      </div>
    </div>
  );
}
