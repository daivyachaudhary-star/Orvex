/** Runs every migration on PGlite and checks the company dashboard is members-only and its numbers add up. */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const STUB = `
create role anon nologin; create role authenticated nologin; create schema auth;
create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now(), last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
grant usage on schema public to authenticated, anon;
-- Supabase grants every new table to these roles; row-level security has to be what protects them.
alter default privileges in schema public grant all on tables to authenticated, anon;`;
const FOUNDER = "00000000-0000-0000-0000-00000000000f";
const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const GHOST = "00000000-0000-0000-0000-00000000000c";

let db: PGlite;
let orvex = "", other = "";
type Q = (sql: string, p?: unknown[]) => Promise<any[]>;
async function as(user: string, fn: (q: Q) => Promise<void>, role = "authenticated") {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    await fn(async (sql, p) => (await db.query<any>(sql, p)).rows);
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
const overview = async (q: Q, id: string) => (await q(`select company_overview($1) as o`, [id]))[0].o;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  for (const f of readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) await db.exec(read(f));
  await db.exec(`
    insert into auth.users (id, email, created_at, last_sign_in_at) values
      ('${FOUNDER}', 'f@x.ee', now(), now()),
      ('${ALICE}', 'a@x.ee', now() - interval '3 days', now()),
      ('${BOB}', 'b@x.ee', now() - interval '60 days', now() - interval '60 days'),
      ('${GHOST}', 'never-confirmed@x.ee', now(), null);
    insert into company (name) values ('Another shop');
    insert into company_member select c.id, u.id from company c, auth.users u where c.source = 'orvex' and u.email = 'f@x.ee';`);
  orvex = (await db.query<any>(`select id from company where source = 'orvex'`)).rows[0].id;
  other = (await db.query<any>(`select id from company where source is null`)).rows[0].id;
  await as(ALICE, async (q) => {
    const b = (await q(`insert into business (name, industry, status) values ('Alice Café', 'cafe_restaurant', 'active') returning id`))[0].id;
    await q(`insert into activity_event (business_id, kind, source) values ($1, 'menu_saved', 'user_provided')`, [b]);
  });
});

describe("company dashboard", () => {
  it("counts real users only: not the founder, not someone who never signed in", async () => {
    await as(FOUNDER, async (q) => {
      const { users } = await overview(q, orvex);
      expect(users).toMatchObject({ total: 2, new30: 1, active7: 1, active30: 1, setUp: 1 });
      expect(users.byWeek).toHaveLength(12);
      expect(users.byWeek.reduce((s: number, w: any) => s + w.n, 0)).toBe(2);
      expect(users.recent.map((r: any) => [r.name, r.status])).toEqual([["Alice Café", "active"], [null, null]]);
      expect(JSON.stringify(users)).not.toContain("@");
    });
  });

  it("adds up money by month and in total", async () => {
    await as(FOUNDER, async (q) => {
      expect((await overview(q, orvex)).money).toMatchObject({ entries: 0, totalIn: 0, totalOut: 0 });
      await q(`insert into company_money (company_id, day, direction, amount, label) values
        ($1, (now() at time zone 'Europe/Tallinn')::date, 'in', 39, 'Café'), ($1, (now() at time zone 'Europe/Tallinn')::date, 'out', 20.5, 'Hosting'), ($1, '2020-01-15', 'out', 100, 'Old')`, [orvex]);
      const { money } = await overview(q, orvex);
      expect(money).toMatchObject({ entries: 3, totalIn: 39, totalOut: 120.5 });
      expect(money.byMonth).toHaveLength(6);
      expect(money.byMonth.at(-1)).toMatchObject({ in: 39, out: 20.5 });
    });
  });

  it("a normal user sees and changes nothing, and cannot make themselves a member", async () => {
    await as(ALICE, async (q) => {
      await expect(overview(q, orvex)).rejects.toThrow(/not a member/);
      for (const tbl of ["company", "company_member", "company_money", "company_review"]) expect(await q(`select * from ${tbl}`), tbl).toEqual([]);
      await expect(q(`insert into company_member values ($1, $2)`, [orvex, ALICE])).rejects.toThrow(/row-level security/);
      await expect(q(`insert into company (name) values ('Mine')`)).rejects.toThrow(/row-level security/);
      await expect(q(`insert into company_money (company_id, day, direction, amount, label) values ($1, '2026-12-01', 'in', 1, 'x')`, [orvex])).rejects.toThrow(/row-level security/);
      await expect(q(`insert into company_review (company_id, origin, rating) values ($1, 'manual', 5)`, [orvex])).rejects.toThrow(/row-level security/);
      expect(await q(`delete from company_money returning id`)).toEqual([]);
    });
    await as("", async (q) => {
      await expect(overview(q, orvex)).rejects.toThrow(/permission denied/);
      await expect(q(`select submit_app_review(5)`)).rejects.toThrow(/permission denied/);
      expect(await q(`select * from company_money`)).toEqual([]);
    }, "anon");
  });

  it("members of one company cannot open another; a company with no source has no user numbers", async () => {
    await as(FOUNDER, async (q) => {
      await expect(overview(q, other)).rejects.toThrow(/not a member/);
    });
    await db.query(`insert into company_member values ($1, $2)`, [other, BOB]);
    await as(BOB, async (q) => {
      const o = await overview(q, other);
      expect(o.users).toBeNull();
      expect(o.reviews).toEqual({ count: 0, average: null });
      await expect(overview(q, orvex)).rejects.toThrow(/not a member/);
    });
  });

  it("each user has one review; members read it but cannot delete or change it", async () => {
    await as(ALICE, async (q) => {
      await q(`select submit_app_review(2, 'Confusing')`);
      await q(`select submit_app_review(4, ' Better now ')`);
      await expect(q(`select submit_app_review(6)`)).rejects.toThrow();
      expect(await q(`select rating, body, author_name from company_review`)).toEqual([{ rating: 4, body: "Better now", author_name: "Alice Café" }]);
      expect(await q(`update company_review set rating = 1 returning id`)).toEqual([]);
    });
    await as(BOB, async (q) => {
      expect(await q(`select * from company_review`)).toEqual([]);
    });
    await as(FOUNDER, async (q) => {
      await q(`insert into company_review (company_id, origin, author_name, rating) values ($1, 'manual', 'Told me in person', 5)`, [orvex]);
      expect((await overview(q, orvex)).reviews).toEqual({ count: 2, average: 4.5 });
      expect(await q(`update company_review set rating = 5 returning id`)).toEqual([]);
      expect((await q(`delete from company_review returning origin`)).map((r) => r.origin)).toEqual(["manual"]);
    });
  });
});
