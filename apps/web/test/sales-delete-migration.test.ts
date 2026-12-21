/** Runs every migration on PGlite and checks "Delete all recorded sales" removes only the owner's own rows. */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const STUB = `
create role anon nologin; create role authenticated nologin; create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
grant usage on schema public to authenticated, anon;`;
const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";

let db: PGlite;
type Q = (sql: string, p?: unknown[]) => Promise<any[]>;
async function as(user: string, fn: (q: Q) => Promise<void>) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    await fn(async (sql, p) => (await db.query<any>(sql, p)).rows);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
let biz = "", bobBiz = "", item = "", bobItem = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  for (const f of readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) await db.exec(read(f));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  await as(ALICE, async (q) => {
    biz = (await q(`insert into business (name, industry) values ('A', 'cafe_restaurant') returning id`))[0].id;
    item = (await q(`insert into offering (business_id, name, unit_price) values ($1, 'Latte', 3.9) returning id`, [biz]))[0].id;
    await q(`select record_sale($1, 1)`, [item]);
    await q(`insert into daily_sales (business_id, offering_id, day, sold, origin, source) values ($1, $2, '2026-12-01', 20, 'manual', 'user_provided')`, [biz, item]);
  });
  await as(BOB, async (q) => {
    bobBiz = (await q(`insert into business (name, industry) values ('B', 'cafe_restaurant') returning id`))[0].id;
    bobItem = (await q(`insert into offering (business_id, name, unit_price) values ($1, 'Tea', 2.5) returning id`, [bobBiz]))[0].id;
    await q(`select record_sale($1, 1)`, [bobItem]);
  });
});

describe("delete all recorded sales", () => {
  it("another owner can't delete someone else's sales or taps", async () => {
    await as(BOB, async (q) => {
      expect(await q(`delete from sale_event where business_id = $1 returning id`, [biz])).toEqual([]);
      expect(await q(`delete from daily_sales where business_id = $1 returning id`, [biz])).toEqual([]);
    });
    await as(ALICE, async (q) => {
      expect((await q(`select count(*)::int as n from sale_event`))[0].n).toBe(1);
      expect((await q(`select count(*)::int as n from daily_sales`))[0].n).toBe(2);
    });
  });

  it("the owner clears their own taps and daily totals, and the wipe can be logged", async () => {
    await as(ALICE, async (q) => {
      expect(await q(`delete from sale_event where business_id = $1 returning id`, [biz])).toHaveLength(1);
      expect(await q(`delete from daily_sales where business_id = $1 returning id`, [biz])).toHaveLength(2);
      await q(`insert into activity_event (business_id, kind, source, detail) values ($1, 'sales_deleted', 'user_provided', '{"kind":"sales_deleted","rows":2,"taps":1,"first":"2026-12-01","last":"2026-12-21"}')`, [biz]);
      expect((await q(`select kind from activity_event`)).map((r) => r.kind)).toEqual(["sales_deleted"]);
    });
    await as(BOB, async (q) => {
      expect((await q(`select count(*)::int as n from sale_event`))[0].n).toBe(1);
    });
  });

  it("taps still can't be edited", async () => {
    await as(BOB, async (q) => {
      await expect(q(`update sale_event set qty = 5`)).rejects.toThrow(/permission denied/);
    });
  });
});
