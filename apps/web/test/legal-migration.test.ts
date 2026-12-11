/** Runs the core and legal-acceptance migrations on PGlite and checks the acceptance record can't be forged or changed. */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");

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

async function as(role: "authenticated" | "anon", user: string, fn: (q: (s: string) => Promise<any[]>) => Promise<void>) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    await fn(async (s) => (await db.query(s)).rows);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(sql("20261211000000_core.sql"));
  await db.exec(sql("20261213000000_legal_acceptance.sql"));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
});

describe("legal_acceptance", () => {
  it("stamps the row with the caller and the server's clock, whatever the client sends", async () => {
    await as("authenticated", ALICE, async (q) => {
      const [r] = await q(
        `insert into legal_acceptance (user_id, terms_version, privacy_version, lang, accepted_at)
         values ('${BOB}', 't1', 'p1', 'et', '2000-01-01') returning user_id, accepted_at`,
      );
      expect(r.user_id).toBe(ALICE);
      expect(new Date(r.accepted_at).getFullYear()).toBeGreaterThan(2000);
    });
  });

  it("lets users see only their own acceptances", async () => {
    await as("authenticated", BOB, async (q) => {
      expect(await q(`select * from legal_acceptance`)).toHaveLength(0);
    });
    await as("authenticated", ALICE, async (q) => {
      expect(await q(`select * from legal_acceptance`)).toHaveLength(1);
    });
  });

  it("cannot be changed or deleted by the user", async () => {
    await as("authenticated", ALICE, async (q) => {
      await expect(q(`update legal_acceptance set terms_version = 'x'`)).rejects.toThrow(/permission denied/);
      await expect(q(`delete from legal_acceptance`)).rejects.toThrow(/permission denied/);
    });
  });

  it("refuses signed-out visitors and unknown languages", async () => {
    await as("anon", "", async (q) => {
      await expect(q(`insert into legal_acceptance (terms_version, privacy_version, lang) values ('t', 'p', 'en')`)).rejects.toThrow();
    });
    await as("authenticated", ALICE, async (q) => {
      await expect(q(`insert into legal_acceptance (terms_version, privacy_version, lang) values ('t', 'p', 'de')`)).rejects.toThrow(/check/);
    });
  });

  it("is removed with the user's account", async () => {
    await db.exec(`delete from auth.users where id = '${ALICE}'`);
    expect((await db.query(`select * from legal_acceptance`)).rows).toHaveLength(0);
  });
});
