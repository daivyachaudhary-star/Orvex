/**
 * Runs the real migration on an in-process Postgres (PGlite) with a stand-in for
 * Supabase's auth schema, then checks versioning, provenance rules and row-level security.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRATION = readFileSync(new URL("../supabase/migrations/20261211000000_core.sql", import.meta.url), "utf8");

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
grant usage on schema public to authenticated, anon;
`;

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";

let db: PGlite;

/** Run statements as a signed-in user, inside a transaction that is kept. */
async function as<T>(user: string, fn: (q: (sql: string, params?: unknown[]) => Promise<T[]>) => Promise<void>) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    await fn(async (sql, params) => (await db.query<T>(sql, params)).rows);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

let aliceBiz = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(MIGRATION);
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  await as<{ id: string }>(ALICE, async (q) => {
    const [b] = await q(`insert into business (name, industry, economic_model, country) values ('Alice Café', 'cafe_restaurant', 'capacity_service', 'EE') returning id`);
    aliceBiz = b!.id;
  });
});

describe("core schema", () => {
  it("defaults the owner to the signed-in user", async () => {
    const r = await db.query<{ owner_id: string }>(`select owner_id from business where id = $1`, [aliceBiz]);
    expect(r.rows[0]!.owner_id).toBe(ALICE);
  });

  it("versions facts instead of overwriting them", async () => {
    await as<any>(ALICE, async (q) => {
      await q(`select record_fact($1, 'avg_spend_gross', '8'::jsonb, 'EUR', 'default', 'placeholder')`, [aliceBiz]);
      await q(`select record_fact($1, 'avg_spend_gross', '9.5'::jsonb, 'EUR', 'user_provided')`, [aliceBiz]);
      const all = await q(`select version, value, source, superseded_at from fact where key = 'avg_spend_gross' order by version`);
      expect(all).toHaveLength(2);
      expect(all[0].superseded_at).not.toBeNull();
      expect(all[1].superseded_at).toBeNull();
      const cur = await q(`select version, value, source from current_fact where key = 'avg_spend_gross'`);
      expect(cur).toEqual([{ version: 2, value: 9.5, source: "user_provided" }]);
    });
  });

  it("records many facts in one call", async () => {
    await as<any>(ALICE, async (q) => {
      const [r] = await q(`select record_facts($1, $2::jsonb) as n`, [
        aliceBiz,
        JSON.stringify([
          { key: "food_cost_share", value: { low: 0.28, mode: 0.32, high: 0.38 }, unit: "share", source: "default", basis: "placeholder" },
          { key: "staff_hourly_cost", value: 15, unit: "EUR/hour", source: "user_provided", asOf: "2026-12-11" },
        ]),
      ]);
      expect(r.n).toBe(2);
    });
  });

  it("refuses a default without a basis, and any simulated fact", async () => {
    await as<any>(ALICE, async (q) => {
      await expect(q(`select record_fact($1, 'x', '1'::jsonb, 'n', 'default')`, [aliceBiz])).rejects.toThrow(/fact_default_has_basis/);
      await expect(q(`select record_fact($1, 'x', '1'::jsonb, 'n', 'simulated')`, [aliceBiz])).rejects.toThrow(/fact_not_simulated/);
    });
  });

  it("refuses edits to a fact's value", async () => {
    await as<any>(ALICE, async (q) => {
      await expect(q(`update fact set value = '1'::jsonb where key = 'staff_hourly_cost'`)).rejects.toThrow(/versioned/);
    });
  });

  it("refuses deleting facts (no delete policy)", async () => {
    await as<any>(ALICE, async (q) => {
      await expect(q(`delete from fact where key = 'staff_hourly_cost'`)).rejects.toThrow(/permission denied/);
    });
  });

  it("hides one owner's business and facts from another", async () => {
    await as<any>(BOB, async (q) => {
      expect(await q(`select * from business`)).toEqual([]);
      expect(await q(`select * from fact`)).toEqual([]);
      await expect(q(`select record_fact($1, 'evil', '1'::jsonb, 'n', 'user_provided')`, [aliceBiz])).rejects.toThrow(/row-level security/);
      await expect(q(`insert into goal (business_id, kind) values ($1, 'more_profit')`, [aliceBiz])).rejects.toThrow(/row-level security/);
    });
  });

  it("accepts any industry name, so new industries need no migration", async () => {
    await as<any>(BOB, async (q) => {
      const [b] = await q(`insert into business (name, industry, status) values ('Bob Salon', 'salon_beauty', 'waitlist') returning industry, economic_model`);
      expect(b).toEqual({ industry: "salon_beauty", economic_model: null });
    });
  });

  it("deleting a business removes its facts", async () => {
    await as<any>(ALICE, async (q) => {
      await q(`delete from business where id = $1`, [aliceBiz]);
    });
    const r = await db.query(`select count(*)::int as n from fact`);
    expect(r.rows[0]).toEqual({ n: 0 });
  });
});
