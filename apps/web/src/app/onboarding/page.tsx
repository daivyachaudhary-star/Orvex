import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getStore } from "@/lib/store";
import { OnboardingWizard } from "./wizard";

export default async function OnboardingPage() {
  const store = getStore();
  if (!(await store.getUser())) redirect("/login");
  const biz = await store.getMyBusiness();
  if (biz?.status === "active") redirect("/profile");
  const { lang, t } = await getI18n();
  return <OnboardingWizard t={t} lang={lang} />;
}
