import Link from "next/link";
import { Fragment } from "react";

/** Renders a translated sentence whose {placeholders} become links, e.g. "accept the {terms}". */
export function LinkedText({ template, links }: { template: string; links: Record<string, { href: string; label: string }> }) {
  const parts = template.split(/(\{\w+\})/g);
  return (
    <>
      {parts.map((p, i) => {
        const key = /^\{(\w+)\}$/.exec(p)?.[1];
        const link = key ? links[key] : undefined;
        return link ? (
          <Link key={i} href={link.href} target="_blank" className="font-bold text-accent-ink underline underline-offset-[3px]">
            {link.label}
          </Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        );
      })}
    </>
  );
}
