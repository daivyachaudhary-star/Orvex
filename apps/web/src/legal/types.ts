/** A paragraph, or a bulleted list. */
export type Block = string | { list: string[] };

export interface LegalSection {
  /** Stable anchor, the same in every language (used for links like /legal/terms#liability). */
  id: string;
  heading: string;
  body: Block[];
}

export interface LegalDoc {
  title: string;
  /** Two or three plain sentences shown above the full text. */
  summary: string;
  sections: LegalSection[];
}

export const LEGAL_DOCS = ["terms", "privacy", "cookies"] as const;
export type LegalDocKey = (typeof LEGAL_DOCS)[number];
export type LegalContent = Record<LegalDocKey, LegalDoc>;
