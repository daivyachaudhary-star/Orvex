/** Runs every migration on PGlite and checks the rules that protect backtest days. */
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
let biz = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  for (const f of readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) await db.exec(read(f));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  await as(ALICE, async (q) => {
    biz = (await q(`insert into business (name, industry) values ('A', 'cafe_restaurant') returning id`))[0].id;
  });
});

const UP = `insert into day_actual (business_id, day, revenue_gross, customers, staff) values ($1, '2026-12-14', $2, $3, $4)
            on conflict (business_id, day) do update set revenue_gross = excluded.revenue_gross, customers = excluded.customers, staff = excluded.staff`;

describe("day_actual schema", () => {
  it("keeps one row per day, and re-entering replaces it", async () => {
    await as(ALICE, async (q) => {
      await q(UP, [biz, 900, 110, 2]);
      await q(UP, [biz, 950, null, 2]);
      expect(await q(`select revenue_gross::float as r, customers, staff, source from day_actual`)).toEqual([{ r: 950, customers: null, staff: 2, source: "user_provided" }]);
    });
  });

  it("refuses an empty day, negative numbers and a self-made 'verified' label", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`insert into day_actual (business_id, day) values ($1, '2026-12-15')`, [biz])).rejects.toThrow();
      await expect(q(`insert into day_actual (business_id, day, customers) values ($1, '2026-12-15', -1)`, [biz])).rejects.toThrow();
      await expect(q(`insert into day_actual (business_id, day, customers, source) values ($1, '2026-12-15', 5, 'verified')`, [biz])).rejects.toThrow();
    });
  });

  it("another owner can neither read nor write these days", async () => {
    await as(BOB, async (q) => {
      expect(await q(`select * from day_actual`)).toEqual([]);
      await expect(q(`insert into day_actual (business_id, day, customers) values ($1, '2026-12-16', 5)`, [biz])).rejects.toThrow();
    });
  });
});
