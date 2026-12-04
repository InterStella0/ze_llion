import { SQL } from "bun";

const MIGRATIONS = `${import.meta.dir}/migrations`;

/**
 * The Postgres in `DATABASE_URL`, run outside this project; without it, a database "ze_llion" on this
 * machine's default port. Kept on `globalThis` because `bun --hot` runs this module afresh on every
 * change: a new pool each time would leave the old one's connections open until Postgres refuses any more.
 */
export const sql: SQL = ((globalThis as { zeLlionSql?: SQL }).zeLlionSql ??= new SQL(process.env.DATABASE_URL ?? "postgres://ze_llion:ze_llion@localhost:5432/ze_llion"));

export async function migrate() {
  await sql`create table if not exists migrations (name text primary key)`;
  const done = new Set((await sql`select name from migrations`).map((row: { name: string }) => row.name));
  for (const name of [...new Bun.Glob("*.sql").scanSync(MIGRATIONS)].sort()) {
    if (done.has(name)) continue;
    await sql.begin(async (tx) => {
      await tx.unsafe(await Bun.file(`${MIGRATIONS}/${name}`).text());
      await tx`insert into migrations (name) values (${name})`;
    });
  }
}
