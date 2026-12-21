/** Runs core + daily-sales migrations on PGlite and checks the rules that protect sales data. */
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
async function as(user: string, fn: (q: (sql: string, p?: unknown[]) => Promise<any[]>) => Promise<void>) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    await fn(async (sql, p) => (await db.query<any>(sql, p)).rows);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
let biz = "", bun = "", bobBiz = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  // Every migration in order, so this also checks the daily-sales one fits after the others.
  for (const f of readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) await db.exec(read(f));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  await as(ALICE, async (q) => {
    biz = (await q(`insert into business (name, industry) values ('A', 'cafe_restaurant') returning id`))[0].id;
    bun = (await q(`insert into offering (business_id, name, unit_price) values ($1, 'Bun', 3.2) returning id`, [biz]))[0].id;
  });
  await as(BOB, async (q) => {
    bobBiz = (await q(`insert into business (name, industry) values ('B', 'cafe_restaurant') returning id`))[0].id;
  });
});

describe("daily sales schema", () => {
  it("stores one row per product and day, and an upsert corrects it", async () => {
    await as(ALICE, async (q) => {
      const up = `insert into daily_sales (business_id, offering_id, day, sold, unsold, origin, source) values ($1, $2, '2026-12-10', $3, 2, 'manual', 'user_provided')
                  on conflict (offering_id, day) do update set sold = excluded.sold, unsold = excluded.unsold, origin = excluded.origin, source = excluded.source`;
      await q(up, [biz, bun, 10]);
      await q(up, [biz, bun, 12]);
      expect(await q(`select sold, unsold, source from daily_sales`)).toEqual([{ sold: 12, unsold: 2, source: "user_provided" }]);
    });
  });

  it("refuses negative counts and a source that does not match the origin", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`insert into daily_sales (business_id, offering_id, day, sold, origin, source) values ($1, $2, '2026-12-09', -1, 'manual', 'user_provided')`, [biz, bun])).rejects.toThrow();
      await expect(q(`insert into daily_sales (business_id, offering_id, day, sold, origin, source) values ($1, $2, '2026-12-09', 1, 'csv', 'verified')`, [biz, bun])).rejects.toThrow(/source_matches_origin/);
    });
  });

  it("does not let an owner pass typed numbers off as till data", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`insert into daily_sales (business_id, offering_id, day, sold, origin, source) values ($1, $2, '2026-12-08', 1, 'till', 'verified')`, [biz, bun])).rejects.toThrow(/row-level security/);
    });
  });

  it("refuses a product from another business", async () => {
    await as(BOB, async (q) => {
      await expect(q(`insert into daily_sales (business_id, offering_id, day, sold, origin, source) values ($1, $2, '2026-12-08', 1, 'manual', 'user_provided')`, [bobBiz, bun])).rejects.toThrow();
      expect(await q(`select * from daily_sales`)).toEqual([]);
      expect(await q(`select * from offering`)).toEqual([]);
    });
  });

  it("records each tap with its time and moves the day's total; undo is a negative tap", async () => {
    await as(ALICE, async (q) => {
      const latte = (await q(`insert into offering (business_id, name, made_ahead) values ($1, 'Latte', false) returning id`, [biz]))[0].id;
      expect((await q(`select record_sale($1) as n`, [latte]))[0].n).toBe(1);
      expect((await q(`select record_sale($1, 2) as n`, [latte]))[0].n).toBe(3);
      expect((await q(`select record_sale($1, -1) as n`, [latte]))[0].n).toBe(2);
      expect((await q(`select count(*)::int as n from sale_event where offering_id = $1`, [latte]))[0].n).toBe(3);
      // Taps can't be edited; since 20261221140000 the owner may delete them all ("Delete all recorded sales").
      await expect(q(`update sale_event set qty = 5 where offering_id = $1`, [latte])).rejects.toThrow(/permission denied/);
    });
    const latte = (await db.query<any>(`select id from offering where name = 'Latte'`)).rows[0].id;
    await as(BOB, async (q) => {
      await expect(q(`select record_sale($1)`, [latte])).rejects.toThrow(/unknown product/);
    });
  });

  it("keeps product names unique on the live menu only", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`insert into offering (business_id, name) values ($1, ' bun ')`, [biz])).rejects.toThrow(/offering_live_name_idx/);
      await q(`update offering set archived_at = now() where id = $1`, [bun]);
      await q(`insert into offering (business_id, name) values ($1, 'Bun')`, [biz]);
      expect((await q(`select count(*)::int as n from daily_sales where offering_id = $1`, [bun]))[0].n).toBe(1); // history kept
    });
  });
});
