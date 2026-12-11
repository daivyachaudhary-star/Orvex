/** The decision-log migration on top of the core one, on an in-process Postgres (PGlite). */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const STUB = `
create role anon nologin; create role authenticated nologin; create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
grant usage on schema public to authenticated, anon;`;
const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
let db: PGlite;
let biz = "";
let decision = "";

async function as(user: string, statement: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return (await db.query<any>(statement, params)).rows;
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

const PINNED = `'staffing', '2026-11-01', '2026-12-01', '{"draft":{}}', '{"metrics":{}}', '[]', '{"id":"cafe-hourly"}', '[]'`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  await db.exec(sql("20261211000000_core.sql"));
  await db.exec(sql("20261212000000_decision_log.sql"));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  biz = (await as(ALICE, `insert into business (name, industry, economic_model) values ('A', 'cafe_restaurant', 'capacity_service') returning id`))[0].id;
  decision = (
    await as(
      ALICE,
      `insert into decision (business_id, title, status, decided_on, kind, starts_on, check_in_on, scenario, prediction, assumptions, engine, facts_used)
       values ($1, 'Cut afternoon', 'decided', '2026-11-01', ${PINNED}) returning id`,
      [biz],
    )
  )[0].id;
});

describe("decision log schema", () => {
  it("freezes the prediction once recorded", async () => {
    await expect(as(ALICE, `update decision set prediction = '{"metrics":{"x":1}}' where id = $1`, [decision])).rejects.toThrow(/pinned/);
    await expect(as(ALICE, `update decision set engine = '{"id":"other"}' where id = $1`, [decision])).rejects.toThrow(/pinned/);
  });

  it("allows the check-in to be added and corrected, stamped with a time", async () => {
    await as(ALICE, `update decision set outcome = '{"actual":{"revenue":1}}', outcome_recorded_at = now() where id = $1`, [decision]);
    await as(ALICE, `update decision set outcome = '{"actual":{"revenue":2}}', outcome_recorded_at = now() where id = $1`, [decision]);
    const [row] = await as(ALICE, `select outcome from decision where id = $1`, [decision]);
    expect(row.outcome.actual.revenue).toBe(2);
    await expect(as(ALICE, `update decision set outcome_recorded_at = null where id = $1`, [decision])).rejects.toThrow(/outcome_stamped/);
  });

  it("allows status changes on a pinned decision", async () => {
    await as(ALICE, `update decision set status = 'reverted' where id = $1`, [decision]);
  });

  it("needs a check-in after the start, and a full pin with any prediction", async () => {
    await expect(
      as(ALICE, `insert into decision (business_id, title, kind, starts_on, check_in_on) values ($1, 'x', 'staffing', '2026-11-01', '2026-11-01')`, [biz]),
    ).rejects.toThrow(/check_in_after_start/);
    await expect(as(ALICE, `insert into decision (business_id, title, prediction) values ($1, 'x', '{}')`, [biz])).rejects.toThrow(/prediction_complete/);
  });

  it("keeps other owners out", async () => {
    expect(await as(BOB, `select id from decision`)).toEqual([]);
    expect(await as(BOB, `update decision set status = 'dropped' where id = $1 returning id`, [decision])).toEqual([]);
  });
});
