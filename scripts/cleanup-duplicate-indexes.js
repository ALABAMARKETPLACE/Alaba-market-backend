/**
 * Removes duplicate indexes and unique constraints from the "public" schema.
 *
 * Indexes are duplicates when they are on the same table with the same columns,
 * uniqueness, operator classes, ordering, expressions and filter. One of each is
 * kept: the primary key, else one a foreign key depends on, else the one with the
 * shortest name (the original, e.g. USER_email_key rather than USER_email_key57).
 *
 * Run from the app directory, so that .env is found:
 *
 *   node scripts/cleanup-duplicate-indexes.js                        # report only
 *   node scripts/cleanup-duplicate-indexes.js --apply --database=NAME
 *
 * --batch=N sets how many are dropped per transaction (default 20). Small batches
 * matter: one large transaction runs out of lock space, which is the fault this
 * script fixes. Each batch briefly locks its table, so run at a quiet time.
 *
 * Before dropping anything it writes a .sql file that recreates what it removes.
 */
const fs = require("fs");
const path = require("path");
require("dotenv").config();
const { Client } = require("pg");

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value === undefined ? true : value];
  }),
);
const APPLY = args.apply === true;
const BATCH = Number(args.batch || 20);

const FIND_INDEXES = `
  SELECT
    format('%I.%I', n.nspname, t.relname) AS table_ident,
    t.relname AS table_name,
    i.relname AS index_name,
    format('%I.%I', n.nspname, i.relname) AS index_ident,
    quote_ident(c.conname) AS constraint_ident,
    CASE WHEN c.oid IS NOT NULL THEN pg_get_constraintdef(c.oid) END AS constraint_def,
    pg_get_indexdef(x.indexrelid) AS index_def,
    x.indisprimary AS is_primary,
    x.indisreplident OR x.indisclustered AS is_special,
    EXISTS (
      SELECT 1 FROM pg_constraint f
      WHERE f.contype = 'f' AND f.conindid = x.indexrelid
    ) AS has_foreign_key,
    concat_ws('|', x.indrelid, i.relam, x.indisunique, x.indnatts, x.indnkeyatts,
      x.indkey::text, x.indclass::text, x.indcollation::text, x.indoption::text,
      coalesce(pg_get_expr(x.indexprs, x.indrelid), ''),
      coalesce(pg_get_expr(x.indpred, x.indrelid), ''),
      coalesce(c.condeferrable, false), coalesce(c.condeferred, false)
    ) AS signature
  FROM pg_index x
  JOIN pg_class i ON i.oid = x.indexrelid
  JOIN pg_class t ON t.oid = x.indrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  LEFT JOIN pg_constraint c
    ON c.conindid = x.indexrelid AND c.conrelid = x.indrelid AND c.contype IN ('p', 'u', 'x')
  WHERE n.nspname = 'public' AND t.relkind = 'r' AND x.indisvalid
    AND coalesce(c.contype, 'u') <> 'x'
`;

function findDuplicates(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.signature)) groups.set(row.signature, []);
    groups.get(row.signature).push(row);
  }

  const rank = (row) => [
    row.is_primary ? 0 : 1,
    row.has_foreign_key ? 0 : 1,
    row.is_special ? 0 : 1,
    row.constraint_ident ? 0 : 1,
    row.index_name.length,
  ];
  const compare = (a, b) => {
    const left = rank(a);
    const right = rank(b);
    for (let i = 0; i < left.length; i += 1) {
      if (left[i] !== right[i]) return left[i] - right[i];
    }
    return a.index_name.localeCompare(b.index_name);
  };

  return [...groups.values()].flatMap((group) =>
    group
      .sort(compare)
      .slice(1)
      .filter((row) => !row.is_primary && !row.has_foreign_key && !row.is_special),
  );
}

const dropSql = (row) =>
  row.constraint_ident
    ? `ALTER TABLE ${row.table_ident} DROP CONSTRAINT ${row.constraint_ident}`
    : `DROP INDEX ${row.index_ident}`;

const restoreSql = (row) =>
  row.constraint_ident
    ? `ALTER TABLE ${row.table_ident} ADD CONSTRAINT ${row.constraint_ident} ${row.constraint_def};`
    : `${row.index_def};`;

async function dropBatch(client, batch) {
  await client.query("BEGIN");
  try {
    // Give up quickly rather than queue the app's queries behind our lock.
    await client.query("SET LOCAL lock_timeout = '3s'");
    for (const row of batch) await client.query(dropSql(row));
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  if (!Number.isInteger(BATCH) || BATCH < 1) throw new Error("--batch must be a positive whole number");

  const env = process.env;
  const database = env.DATABASE_DATABASE || env.DATABASE;
  const client = new Client({
    host: env.DATABASE_HOST,
    port: Number(env.DATABASE_PORT || 5432),
    user: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
    database,
    ssl: String(env.DATABASE_SSL) === "true" ? { rejectUnauthorized: false } : false,
  });
  await client.connect();

  try {
    const { rows } = await client.query(FIND_INDEXES);
    const duplicates = findDuplicates(rows);

    const perTable = {};
    for (const row of rows) {
      perTable[row.table_name] = perTable[row.table_name] || { indexes: 0, to_drop: 0 };
      perTable[row.table_name].indexes += 1;
    }
    for (const row of duplicates) perTable[row.table_name].to_drop += 1;

    console.log(`Database: ${database} on ${env.DATABASE_HOST}`);
    console.table(
      Object.fromEntries(
        Object.entries(perTable)
          .filter(([, counts]) => counts.to_drop > 0)
          .sort(([, a], [, b]) => b.to_drop - a.to_drop),
      ),
    );
    console.log(`${rows.length} indexes, ${duplicates.length} duplicates, ${rows.length - duplicates.length} would remain.`);

    if (!APPLY) {
      console.log("Report only, nothing changed. To drop: --apply --database=" + database);
      return;
    }
    if (args.database !== database) {
      throw new Error(`Refusing to drop: pass --database=${database} to confirm the target.`);
    }
    if (duplicates.length === 0) return;

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const restoreFile = path.resolve(`restore-indexes-${database}-${stamp}.sql`);
    fs.writeFileSync(restoreFile, duplicates.map(restoreSql).join("\n") + "\n", { flag: "wx" });
    console.log(`Restore file: ${restoreFile}`);

    // Batches never mix tables, so each transaction locks only one.
    duplicates.sort((a, b) => a.table_ident.localeCompare(b.table_ident));
    let dropped = 0;
    let size = BATCH;
    let attempts = 0;
    while (dropped < duplicates.length) {
      const first = duplicates[dropped];
      const batch = duplicates
        .slice(dropped, dropped + size)
        .filter((row) => row.table_ident === first.table_ident);
      try {
        await dropBatch(client, batch);
        dropped += batch.length;
        attempts = 0;
        process.stdout.write(`\rDropped ${dropped}/${duplicates.length}`);
      } catch (error) {
        const outOfLocks = error.code === "53200";
        const busy = error.code === "55P03" || error.code === "40P01";
        if (outOfLocks && size > 1) {
          size = Math.ceil(size / 2);
        } else if ((busy || outOfLocks) && attempts < 30) {
          attempts += 1;
          await new Promise((resolve) => setTimeout(resolve, 2000));
        } else {
          console.log(`\nStopped after ${dropped} drops. It is safe to run again.`);
          throw error;
        }
      }
    }
    console.log("\nDone.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
