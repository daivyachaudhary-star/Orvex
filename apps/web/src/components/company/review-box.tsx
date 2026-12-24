import Link from "next/link";
import type { Dict } from "@/i18n";
import type { ReviewBox } from "@/lib/company/load";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ReviewForm } from "./review-form";

/** On the profile page: the review form for users, a link to the dashboard for its members. */
export function ReviewBoxCard({ t, box }: { t: Dict; box: ReviewBox }) {
  const b = t.company.box;
  if (box.kind === "hidden") return null;
  if (box.kind === "member")
    return (
      <Card>
        <h2 className="text-[15px] font-extrabold">{b.memberTitle}</h2>
        <p className="mt-1 text-[14px] text-muted-foreground">{b.memberBody}</p>
        <Link href="/company" className={buttonClass("ghost", "mt-4")}>{b.open}</Link>
      </Card>
    );
  return (
    <Card>
      <h2 className="text-[15px] font-extrabold">{b.title}</h2>
      <p className="mb-3 mt-1 text-[13px] text-muted-foreground">{b.help}</p>
      <ReviewForm c={t.company} rating={box.rating} body={box.body} />
    </Card>
  );
}
