import { LEGAL_IS_DRAFT } from "@/legal/versions";

export function LegalDraftBanner({ text }: { text: string }) {
  if (!LEGAL_IS_DRAFT) return null;
  return (
    <p role="note" className="rounded-control bg-[var(--src-default-bg)] px-4 py-3 text-[13.5px] font-semibold text-[var(--src-default)]">
      {text}
    </p>
  );
}
