/** The lookup migration: register fields on business, found places on location, one main location. */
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
async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T[]> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return (await db.query<T>(sql, p)).rows;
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
  biz = (await as<{ id: string }>(ALICE, `insert into business (name, industry) values ('Lumi', 'cafe_restaurant') returning id`))[0]!.id;
});

describe("business lookup schema", () => {
  it("stores the register entry, and refuses a bad code or a code without a name", async () => {
    await as(ALICE, `update business set registry_code = '12345678', legal_name = 'Lumi OÜ', register_checked_on = '2026-12-12' where id = $1`, [biz]);
    await expect(as(ALICE, `update business set registry_code = '123' where id = $1`, [biz])).rejects.toThrow();
    await expect(as(ALICE, `update business set legal_name = null where id = $1`, [biz])).rejects.toThrow();
  });

  it("stores found places, allows one main location, and keeps other users out", async () => {
    await as(ALICE, `insert into location (business_id, name, city, found_via, found_ref, found_on, lat, lon, is_primary) values ($1, 'Lumi', 'Tallinn', 'osm', 'node/1', '2026-12-12', 59.4, 24.7, true)`, [biz]);
    await as(ALICE, `insert into location (business_id, name, city, found_via, found_ref) values ($1, 'Lumi Tartu', 'Tartu', 'osm', 'way/2')`, [biz]);
    await expect(as(ALICE, `insert into location (business_id, name, is_primary) values ($1, 'Second main', true)`, [biz])).rejects.toThrow();
    await expect(as(ALICE, `insert into location (business_id, name, found_via) values ($1, 'No ref', 'osm')`, [biz])).rejects.toThrow();
    await expect(as(ALICE, `insert into location (business_id, name, found_via, found_ref) values ($1, 'Bad', 'yelp', 'x')`, [biz])).rejects.toThrow();
    expect(await as(BOB, `select * from location`)).toEqual([]);
    expect((await as<{ n: number }>(ALICE, `select count(*)::int as n from location`))[0]!.n).toBe(2);
  });
});
