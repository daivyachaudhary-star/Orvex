import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { isDemoMode } from "@/lib/supabase/config";
import { Card } from "@/components/ui/card";
import { LoginForm } from "./login-form";
import { LinkedText } from "@/components/legal/linked-text";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (isDemoMode()) redirect("/onboarding");
  const { t } = await getI18n();
  const linkFailed = (await searchParams).error === "1";
  return (
    <Card className="mx-auto mt-8 max-w-md fade-up">
      <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t.login.title}</h1>
      <p className="mb-5 mt-1 text-muted-foreground">{t.login.subtitle}</p>
      {linkFailed && <p role="alert" className="mb-4 text-[13.5px] font-semibold text-[var(--src-default)]">{t.login.linkFailed}</p>}
      <LoginForm labels={t.login} />
      <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
        <LinkedText
          template={t.legal.loginNotice}
          links={{ terms: { href: "/legal/terms", label: t.legal.terms }, privacy: { href: "/legal/privacy", label: t.legal.privacy } }}
        />
      </p>
    </Card>
  );
}
