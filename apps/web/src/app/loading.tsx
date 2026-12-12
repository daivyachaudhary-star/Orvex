import { getI18n } from "@/i18n/server";

/** Shown immediately when a page is opened, while the server prepares it, so a click always gets a response. */
export default async function Loading() {
  const { t } = await getI18n();
  return (
    <div role="status" aria-live="polite" aria-busy className="grid gap-4">
      <span className="sr-only">{t.common.loading}</span>
      <div className="skeleton h-[180px] rounded-card" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="skeleton h-[140px] rounded-card" />
        <div className="skeleton h-[140px] rounded-card" />
      </div>
      <div className="skeleton h-[90px] rounded-card" />
    </div>
  );
}
