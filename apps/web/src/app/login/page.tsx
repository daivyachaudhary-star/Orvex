import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { isDemoMode } from "@/lib/supabase/config";
import { Card } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (isDemoMode()) redirect("/onboarding");
  const { t } = await getI18n();
  return (
    <Card className="mx-auto mt-8 max-w-md fade-up">
      <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t.login.title}</h1>
      <p className="mb-5 mt-1 text-muted-foreground">{t.login.subtitle}</p>
      <LoginForm labels={t.login} />
    </Card>
  );
}
