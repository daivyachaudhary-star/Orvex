import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { fill, LOCALE } from "@/i18n";
import { DOC_VERSION, getLegalDoc, LEGAL_DOCS, LEGAL_UPDATED, type LegalDocKey } from "@/legal";
import { Card } from "@/components/ui/card";
import { LegalDraftBanner } from "@/components/legal/draft-banner";

const isDoc = (v: string): v is LegalDocKey => (LEGAL_DOCS as readonly string[]).includes(v);

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  if (!isDoc(doc)) return {};
  const { t } = await getI18n();
  return { title: `${t.legal[doc]} · ${t.common.appName}` };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  if (!isDoc(doc)) notFound();
  const { lang, t } = await getI18n();
  const d = getLegalDoc(lang, doc);
  const date = new Date(`${LEGAL_UPDATED}T12:00:00Z`).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });

  return (
    <article className="mx-auto grid max-w-3xl gap-4">
      <LegalDraftBanner text={t.legal.draftBanner} />
      <Card>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[34px]">{d.title}</h1>
        <p className="mt-1 text-[13px] font-semibold text-muted-foreground">
          {fill(t.legal.updated, { date })} · {fill(t.legal.version, { v: DOC_VERSION[doc] })}
        </p>
        <div className="mt-5 rounded-control bg-accent-soft px-4 py-3">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-accent-ink">{t.legal.inShort}</p>
          <p className="mt-1 text-[15px] leading-relaxed">{d.summary}</p>
        </div>
        {d.sections.length > 3 && (
          <nav aria-label={t.legal.contents} className="mt-5">
            <p className="text-[13px] font-bold text-muted-foreground">{t.legal.contents}</p>
            <ol className="mt-1.5 grid gap-x-6 gap-y-1 text-[14px] sm:grid-cols-2">
              {d.sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="text-accent-ink hover:underline underline-offset-[3px]">{s.heading}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="mt-6 grid gap-6">
          {d.sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-6">
              <h2 className="text-[18px] font-extrabold tracking-[-0.02em]">{s.heading}</h2>
              <div className="mt-2 grid gap-2.5 text-[15px] leading-relaxed">
                {s.body.map((b, i) =>
                  typeof b === "string" ? (
                    <p key={i}>{b}</p>
                  ) : (
                    <ul key={i} className="grid list-disc gap-1.5 pl-5 marker:text-muted-foreground">
                      {b.list.map((li, j) => <li key={j}>{li}</li>)}
                    </ul>
                  ),
                )}
              </div>
            </section>
          ))}
        </div>
      </Card>
      <p className="px-1 text-[13.5px] text-muted-foreground">
        {t.legal.otherDocs}:{" "}
        {LEGAL_DOCS.filter((k) => k !== doc).map((k, i) => (
          <span key={k}>
            {i > 0 && " · "}
            <Link href={`/legal/${k}`} className="font-bold text-accent-ink hover:underline underline-offset-[3px]">{t.legal[k]}</Link>
          </span>
        ))}
      </p>
    </article>
  );
}
