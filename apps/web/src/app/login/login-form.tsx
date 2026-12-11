"use client";
import { useActionState } from "react";
import { sendMagicLink } from "./actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";

export function LoginForm({ labels }: { labels: { email: string; send: string; sent: string; error: string } }) {
  const [state, action, pending] = useActionState(sendMagicLink, { status: "idle" as const });
  if (state.status === "sent") return <p className="font-semibold text-accent-ink">{labels.sent}</p>;
  return (
    <form action={action} className="grid gap-4">
      <div>
        <Label htmlFor="email">{labels.email}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      {state.status === "error" && <p className="text-[13.5px] font-semibold text-[var(--src-default)]">{labels.error}</p>}
      <Button type="submit" disabled={pending}>{labels.send}</Button>
    </form>
  );
}
