"use client";
import { useActionState } from "react";
import { sendMagicLink, type MagicLinkState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import type { MagicLinkFailure } from "@/lib/auth/magic-link-error";

type Labels = { email: string; send: string; sent: string; errors: Record<MagicLinkFailure, string> };

export function LoginForm({ labels }: { labels: Labels }) {
  const [state, action, pending] = useActionState<MagicLinkState, FormData>(sendMagicLink, { status: "idle" });
  if (state.status === "sent") return <p className="font-semibold text-accent-ink">{labels.sent}</p>;
  return (
    <form action={action} className="grid gap-4">
      <div>
        <Label htmlFor="email">{labels.email}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-[13.5px] font-semibold text-[var(--src-default)]">{labels.errors[state.reason]}</p>
      )}
      <Button type="submit" disabled={pending}>{labels.send}</Button>
    </form>
  );
}
