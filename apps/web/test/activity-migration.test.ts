/** Runs every migration on PGlite and checks the activity log is private to its business and append-only. */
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
let biz = "", bobBiz = "", ev = "";
const SIM = `{"kind":"simulation_run","name":"Close at 17","scenarioKind":"hours","draft":{"kind":"hours","changes":[]},"verdict":"better","profit":null}`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  for (const f of readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) await db.exec(read(f));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  await as(ALICE, async (q) => {
    biz = (await q(`insert into business (name, industry) values ('A', 'cafe_restaurant') returning id`))[0].id;
    ev = (await q(`insert into activity_event (business_id, kind, source, detail) values ($1, 'simulation_run', 'simulated', $2) returning id`, [biz, SIM]))[0].id;
    await q(`insert into activity_event (business_id, kind, actor, source, detail) values ($1, 'fact_edited', 'chronos', 'user_provided', '{"kind":"fact_edited","key":"staff_hourly_cost","from":14,"to":15,"fromSource":"default"}')`, [biz]);
  });
  await as(BOB, async (q) => {
    bobBiz = (await q(`insert into business (name, industry) values ('B', 'cafe_restaurant') returning id`))[0].id;
  });
});

describe("activity log", () => {
  it("the owner reads their events, newest first", async () => {
    await as(ALICE, async (q) => {
      expect((await q(`select kind, actor, user_id from activity_event order by created_at desc`)).map((r) => [r.kind, r.actor, r.user_id])).toEqual([
        ["fact_edited", "chronos", ALICE],
        ["simulation_run", "owner", ALICE],
      ]);
    });
  });

  it("another user sees nothing and cannot write into someone else's log", async () => {
    await as(BOB, async (q) => {
      expect(await q(`select * from activity_event`)).toEqual([]);
      await expect(q(`insert into activity_event (business_id, kind, source) values ($1, 'menu_saved', 'user_provided')`, [biz])).rejects.toThrow(/row-level security/);
      await expect(q(`insert into activity_event (business_id, user_id, kind, source) values ($1, $2, 'menu_saved', 'user_provided')`, [bobBiz, ALICE])).rejects.toThrow(/row-level security/);
    });
  });

  it("is append-only: no edits, no deletes, even by the owner", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`update activity_event set source = 'verified' where id = $1`, [ev])).rejects.toThrow(/permission denied/);
      await expect(q(`delete from activity_event where id = $1`, [ev])).rejects.toThrow(/permission denied/);
    });
    await expect(db.query(`update activity_event set source = 'verified' where id = $1`, [ev])).rejects.toThrow(/append-only/);
  });

  it("refuses unknown kinds, sources, actors and non-object details", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`insert into activity_event (business_id, kind, source) values ($1, 'deleted_everything', 'user_provided')`, [biz])).rejects.toThrow();
      await expect(q(`insert into activity_event (business_id, kind, source) values ($1, 'menu_saved', 'guessed')`, [biz])).rejects.toThrow();
      await expect(q(`insert into activity_event (business_id, kind, actor, source) values ($1, 'menu_saved', 'robot', 'user_provided')`, [biz])).rejects.toThrow();
      await expect(q(`insert into activity_event (business_id, kind, source, detail) values ($1, 'menu_saved', 'user_provided', '[1]')`, [biz])).rejects.toThrow();
    });
  });

  it("deleting the business deletes its log", async () => {
    await as(ALICE, async (q) => {
      await q(`delete from business where id = $1`, [biz]);
    });
    expect((await db.query(`select count(*)::int as n from activity_event`)).rows).toEqual([{ n: 0 }]);
  });
});
