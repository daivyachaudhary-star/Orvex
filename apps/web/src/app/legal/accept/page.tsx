import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { isDemoMode } from "@/lib/supabase/config";
import { createSupabaseServer } from "@/lib/supabase/server";
import { demoHasAccepted, hasAcceptedAny, hasAcceptedCurrent, safeNext } from "@/lib/legal/acceptance";
import { getLegalDoc, LEGAL_DOCS } from "@/legal";
import { Card } from "@/components/ui/card";
import { LinkedText } from "@/components/legal/linked-text";
import { LegalDraftBanner } from "@/components/legal/draft-banner";
import { AcceptForm } from "./accept-form";

/** Shown after the first sign-in, and again whenever the Terms or Privacy Policy version changes. */
export default async function AcceptPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const { lang, t } = await getI18n();

  let accepted: { current: boolean; any: boolean };
  if (isDemoMode()) {
    accepted = demoHasAccepted();
  } else {
    const sb = await createSupabaseServer();
    const { data } = await sb.auth.getUser();
    if (!data.user) redirect("/login");
    accepted = { current: await hasAcceptedCurrent(sb), any: await hasAcceptedAny(sb) };
  }
  if (accepted.current) redirect(next);

  const a = t.legal.accept;
  const links = { terms: { href: "/legal/terms", label: t.legal.terms }, privacy: { href: "/legal/privacy", label: t.legal.privacy } };
  return (
    <div className="mx-auto mt-4 grid max-w-2xl gap-4 fade-up">
      <LegalDraftBanner text={t.legal.draftBanner} />
      <Card>
        <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{accepted.any ? a.updatedTitle : a.title}</h1>
        <p className="mb-5 mt-1 text-muted-foreground">{accepted.any ? a.updatedSubtitle : a.subtitle}</p>
        <ul className="mb-6 grid gap-3">
          {LEGAL_DOCS.map((k) => (
            <li key={k} className="rounded-control px-4 py-3 shadow-[inset_0_0_0_1px_var(--border)]">
              <a href={`/legal/${k}`} target="_blank" className="font-bold text-accent-ink hover:underline underline-offset-[3px]">
                {t.legal[k]} ↗
              </a>
              <p className="mt-0.5 text-[14px] text-muted-foreground">{getLegalDoc(lang, k).summary}</p>
            </li>
          ))}
        </ul>
        <AcceptForm
          next={next}
          termsLabel={<LinkedText template={a.checkbox} links={links} />}
          businessLabel={a.businessOnly}
          labels={{ submit: a.submit, required: a.required, error: a.error }}
        />
        {!accepted.any && <p className="mt-4 text-[13px] text-muted-foreground">{a.decline}</p>}
      </Card>
    </div>
  );
}
