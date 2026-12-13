/** Runs every migration on PGlite and checks that saved CHRONOS conversations stay private to their owner. */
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
let biz = "", bobBiz = "", chat = "", msg = "";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUB);
  for (const f of readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort()) await db.exec(read(f));
  await db.exec(`insert into auth.users values ('${ALICE}'), ('${BOB}');`);
  await as(ALICE, async (q) => {
    biz = (await q(`insert into business (name, industry) values ('A', 'cafe_restaurant') returning id`))[0].id;
    chat = (await q(`insert into chronos_chat (business_id, title) values ($1, 'Close earlier?') returning id`, [biz]))[0].id;
    msg = (await q(`insert into chronos_message (chat_id, role, body) values ($1, 'user', '{"text":"Close earlier?"}') returning id`, [chat]))[0].id;
    await q(`insert into chronos_message (chat_id, role, body) values ($1, 'assistant', '{"answer":{"text":"…"}}')`, [chat]);
  });
  await as(BOB, async (q) => {
    bobBiz = (await q(`insert into business (name, industry) values ('B', 'cafe_restaurant') returning id`))[0].id;
  });
});

describe("saved CHRONOS conversations", () => {
  it("the owner reads their conversation, messages in order", async () => {
    await as(ALICE, async (q) => {
      expect(await q(`select title, user_id from chronos_chat`)).toEqual([{ title: "Close earlier?", user_id: ALICE }]);
      expect((await q(`select role from chronos_message where chat_id = $1 order by created_at`, [chat])).map((r) => r.role)).toEqual(["user", "assistant"]);
    });
  });

  it("another user sees nothing and cannot write into it", async () => {
    await as(BOB, async (q) => {
      expect(await q(`select * from chronos_chat`)).toEqual([]);
      expect(await q(`select * from chronos_message`)).toEqual([]);
      await expect(q(`insert into chronos_message (chat_id, role, body) values ($1, 'user', '{"text":"hi"}')`, [chat])).rejects.toThrow(/row-level security/);
      // Cannot open a conversation in someone else's business, or in their own name.
      await expect(q(`insert into chronos_chat (business_id, title) values ($1, 'x')`, [biz])).rejects.toThrow(/row-level security/);
      await expect(q(`insert into chronos_chat (business_id, user_id, title) values ($1, $2, 'x')`, [bobBiz, ALICE])).rejects.toThrow(/row-level security/);
      expect(await q(`update chronos_message set body = '{"text":"changed"}' where id = $1 returning id`, [msg])).toEqual([]);
      expect(await q(`delete from chronos_chat where id = $1 returning id`, [chat])).toEqual([]);
    });
  });

  it("refuses bad roles, blank titles, moving a conversation and deleting single messages", async () => {
    await as(ALICE, async (q) => {
      await expect(q(`insert into chronos_message (chat_id, role, body) values ($1, 'system', '{}')`, [chat])).rejects.toThrow();
      await expect(q(`insert into chronos_chat (business_id, title) values ($1, '  ')`, [biz])).rejects.toThrow();
      await expect(q(`update chronos_message set role = 'assistant' where id = $1`, [msg])).rejects.toThrow(/keeps its conversation/);
      await expect(q(`delete from chronos_message where id = $1`, [msg])).rejects.toThrow(/permission denied/);
    });
  });

  it("deleting a conversation deletes its messages", async () => {
    await as(ALICE, async (q) => {
      expect(await q(`delete from chronos_chat where id = $1 returning id`, [chat])).toHaveLength(1);
    });
    expect((await db.query(`select count(*)::int as n from chronos_message`)).rows).toEqual([{ n: 0 }]);
  });
});
