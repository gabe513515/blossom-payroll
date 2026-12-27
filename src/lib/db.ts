import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<LocalDb> };

function assertDatabaseConfigured() {
  if (databaseUrl !== "") return;
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !building) {
    throw new Error("DATABASE_URL is required in production.");
  }
}

type LocalDb = { query: <T>(text: string, params: unknown[]) => T[] };

// node:sqlite ships with Node 22+ but is missing from @types/node 20, so load it
// through require with a minimal local type instead of a static import.
type SqliteStatement = { all: (...params: unknown[]) => unknown[]; run: (...params: unknown[]) => unknown; get: (...params: unknown[]) => unknown };
type DatabaseSync = { exec: (sql: string) => void; prepare: (sql: string) => SqliteStatement };
const nodeRequire = createRequire(import.meta.url);
function openSqlite(): DatabaseSync {
  const { DatabaseSync: Ctor } = nodeRequire("node:sqlite") as { DatabaseSync: new (path: string) => DatabaseSync };
  return new Ctor(":memory:");
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  assertDatabaseConfigured();
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("The payroll database is not available.");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await cache.dbLocal).query<T>(text, params);
}

/**
 * Local fallback database (no DATABASE_URL), e.g. on Render's free tier.
 *
 * This used to be in-memory PGlite (Postgres compiled to WebAssembly). PGlite's
 * WebAssembly heap needs several hundred MB, which pushed the Next.js server past
 * the 512 MB limit of Render's free instance and got it OOM-killed in a restart
 * loop. Node's built-in SQLite runs the same schema and seed data in a few MB.
 * The data lives in memory, so it resets whenever the service restarts.
 */
async function startLocal(): Promise<LocalDb> {
  const db = openSqlite();
  db.exec("pragma foreign_keys = off");
  db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set(
    (db.prepare("select name from schema_migrations").all() as { name: string }[]).map((r) => r.name),
  );
  const dir = path.join(process.cwd(), "migrations");
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const migration = await readFile(path.join(dir, file), "utf8");
    db.exec("begin");
    try {
      runMigration(db, file, migration);
      db.prepare("insert into schema_migrations (name) values (?)").run(file);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
  relaxOvernightChecks(db);
  return {
    query<T>(text: string, params: unknown[]) {
      const statement = db.prepare(toSqliteQuery(text));
      const bound = params.map(bindValue);
      const rows = statement.all(...(bound as never[])) as Record<string, unknown>[];
      return rows.map((row) => ({ ...row })) as T[];
    },
  };
}

function relaxOvernightChecks(db: DatabaseSync) {
  rebuildWithoutCheck(db, "timesheets", /check\s*\(\s*clock_out\s*>\s*clock_in\s*\)/i);
  rebuildWithoutCheck(db, "shifts", /check\s*\(\s*end_time\s*>\s*start_time\s*\)/i);
  rebuildWithoutCheck(db, "employees", /check\s*\(\s*status\s+in\s*\(\s*'active'\s*,\s*'on_leave'\s*,\s*'inactive'\s*\)\s*\)/i);
}

function rebuildWithoutCheck(db: DatabaseSync, table: string, check: RegExp) {
  const row = db.prepare("select sql from sqlite_master where type = 'table' and name = ?").get(table) as
    | { sql: string }
    | undefined;
  if (!row || !check.test(row.sql)) return;
  const tmp = table + "_overnight";
  const indexes = (
    db
      .prepare("select sql from sqlite_master where type = 'index' and tbl_name = ? and sql is not null")
      .all(table) as { sql: string }[]
  ).map((r) => r.sql);
  const cols = columnNames(db, table).join(", ");
  const createSql = row.sql
    .replace(check, "check (1 = 1)")
    .replace(new RegExp('^(create table\\s+(if not exists\\s+)?)"?' + table + '"?', "i"), "$1" + tmp);
  db.exec(createSql);
  db.exec("insert into " + tmp + " (" + cols + ") select " + cols + " from " + table);
  db.exec("drop table " + table);
  db.exec("alter table " + tmp + " rename to " + table);
  for (const index of indexes) db.exec(index);
}

function bindValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** Translate the Postgres SQL used by the app into SQLite. */
export function toSqliteQuery(text: string): string {
  return text
    .replace(/\$(\d+)/g, "?$1")
    .replace(/(\bselect\b[\s\S]*?)(\s+on\s+conflict\b)/i, (m, sel: string, oc: string) =>
      /\bwhere\b/i.test(sel) || !/^\s*insert\b/i.test(text) ? m : sel + " where true" + oc,
    )
    .replace(/::\s*(text|int|integer|bigint|numeric|boolean|date|time|timestamptz|double precision)\b/g, "")
    .replace(/\bilike\b/gi, "like")
    .replace(/\bnow\(\)\s*\+\s*interval\s*'(\d+)\s+(day|days|hour|hours|year|years)'/gi, "datetime('now', '+$1 $2')")
    .replace(/\bnow\(\)/gi, "CURRENT_TIMESTAMP");
}

function splitStatements(sqlText: string): string[] {
  // Strip the plpgsql DO block first (handled separately), then split on ";"
  // outside of single-quoted strings.
  const statements: string[] = [];
  let current = "";
  let inString = false;
  let inDollar = false;
  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    if (!inString && ch === "$" && sqlText[i + 1] === "$") {
      inDollar = !inDollar;
      current += "$$";
      i++;
      continue;
    }
    if (!inString && !inDollar && ch === "-" && sqlText[i + 1] === "-") {
      // skip "--" line comments (they may contain ";" or quotes)
      const nl = sqlText.indexOf("\n", i);
      i = nl === -1 ? sqlText.length : nl;
      current += "\n";
      continue;
    }
    if (ch === "'") {
      if (inString && sqlText[i + 1] === "'") {
        current += "''";
        i++;
        continue;
      }
      inString = !inString;
    }
    if (ch === ";" && !inString && !inDollar) {
      statements.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) statements.push(current);
  return statements.map((s) => s.trim()).filter(Boolean);
}

function stripComments(statement: string): string {
  return statement
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .trim();
}

function translateDdl(statement: string): string {
  return statement
    .replace(/\bserial\b/gi, "integer")
    .replace(/\btimestamptz\b/gi, "text")
    .replace(/\bdouble precision\b/gi, "real")
    .replace(/\bnow\(\)/gi, "CURRENT_TIMESTAMP")
    .replace(/\bilike\b/gi, "like")
    .replace(/^(\s*update\s+[a-z_]+)\s+(?!set\b)([a-z_]+)\b/i, "$1 as $2");
}

function columnNames(db: DatabaseSync, table: string): string[] {
  return (db.prepare("pragma table_info(" + table + ")").all() as { name: string }[]).map((c) => c.name);
}

/** Rebuild a table without its single-column UNIQUE constraints (SQLite cannot drop them in place). */
function dropSingleColumnUniques(db: DatabaseSync, table: string, columns: string[]) {
  const row = db.prepare("select sql from sqlite_master where type = 'table' and name = ?").get(table) as
    | { sql: string }
    | undefined;
  if (!row) return;
  let createSql = row.sql;
  for (const column of columns) {
    createSql = createSql.replace(new RegExp("(\\b" + column + "\\s+text\\s+not\\s+null)\\s+unique", "i"), "$1");
  }
  // table-level unique (...) constraints
  createSql = createSql.replace(/,\s*unique\s*\([^)]*\)/gi, "");
  if (createSql === row.sql) return;
  const tmp = table + "_rebuild";
  const indexes = (
    db
      .prepare("select sql from sqlite_master where type = 'index' and tbl_name = ? and sql is not null")
      .all(table) as { sql: string }[]
  ).map((r) => r.sql);
  const cols = columnNames(db, table).join(", ");
  db.exec(createSql.replace(new RegExp("^(create table\\s+(if not exists\\s+)?)" + table, "i"), "$1" + tmp));
  db.exec("insert into " + tmp + " (" + cols + ") select " + cols + " from " + table);
  db.exec("drop table " + table);
  db.exec("alter table " + tmp + " rename to " + table);
  for (const index of indexes) db.exec(index);
}

function runMigration(db: DatabaseSync, file: string, migration: string) {
  // 012_companies.sql contains a plpgsql DO block that drops the old single-column
  // unique constraints on departments, employees, and pay_runs before adding
  // per-company unique constraints. SQLite cannot run plpgsql, so emulate it.
  const hasDoBlock = /do \$\$/i.test(migration);
  const withoutDo = migration.replace(/do \$\$[\s\S]*?end \$\$;/gi, "");
  if (hasDoBlock) {
    dropSingleColumnUniques(db, "departments", ["name"]);
    dropSingleColumnUniques(db, "employees", ["email"]);
    dropSingleColumnUniques(db, "pay_runs", []);
  }
  for (const raw of splitStatements(withoutDo)) {
    const statement = stripComments(raw);
    if (!statement) continue;
    if (/^select\s+setval\s*\(/i.test(statement)) continue;
    if (/^create\s+(or\s+replace\s+)?function\b/i.test(statement)) continue;
    if (/^drop\s+trigger\b/i.test(statement)) continue;
    const trigger = statement.match(/^create\s+trigger\s+(\S+)\s+before\s+(update|delete)\s+on\s+(\S+)/i);
    if (trigger) {
      db.exec(
        "create trigger if not exists " +
          trigger[1] +
          " before " +
          trigger[2] +
          " on " +
          trigger[3] +
          " begin select raise(abort, '" +
          trigger[3] +
          " is append-only'); end;",
      );
      continue;
    }
    if (/^alter\s+table\s+\S+\s+drop\s+constraint/i.test(statement)) continue;
    if (/^alter\s+table\s+\S+\s+alter\s+column\s+\S+\s+(set|drop)\s+not\s+null/i.test(statement)) continue;
    const addCheck = statement.match(/^alter\s+table\s+\S+\s+add\s+constraint\s+\S+\s+check\b/i);
    if (addCheck) continue; // SQLite cannot add CHECK constraints after table creation; the app validates inputs.
    const addUnique = statement.match(
      /^alter\s+table\s+(\S+)\s+add\s+constraint\s+(\S+)\s+unique\s*(\([^)]*\))\s*$/i,
    );
    if (addUnique) {
      db.exec("create unique index if not exists " + addUnique[2] + " on " + addUnique[1] + " " + addUnique[3]);
      continue;
    }
    let translated = translateDdl(statement);
    const addColumn = translated.match(/^alter\s+table\s+(\S+)\s+add\s+column\s+if\s+not\s+exists\s+(\S+)/i);
    if (addColumn) {
      if (columnNames(db, addColumn[1]).includes(addColumn[2].toLowerCase())) continue;
      translated = translated.replace(/add\s+column\s+if\s+not\s+exists/i, "add column");
    }
    // Postgres "from (values ...) as t(col, ...)" -> SQLite supports the VALUES
    // table but names its columns column1, column2, ... and has no column alias list.
    const valuesAlias = translated.match(/from\s*\(\s*values[\s\S]*?\)\s*as\s+([a-z_]+)\s*\(([^)]*)\)/i);
    if (valuesAlias) {
      const alias = valuesAlias[1];
      const cols = valuesAlias[2].split(",").map((c) => c.trim());
      translated = translated.replace(valuesAlias[0], valuesAlias[0].replace(/\)\s*as\s+[a-z_]+\s*\([^)]*\)$/i, ") as " + alias));
      cols.forEach((col, i) => {
        translated = translated.replace(new RegExp("\\b" + col + "\\b", "g"), (m, offset: number) => {
          // keep the column list of the INSERT target unchanged
          const before = translated.slice(0, offset);
          const insertTarget = /^insert\s+into\s+\S+\s*\([^)]*$/i.test(before);
          return insertTarget ? m : "column" + (i + 1);
        });
      });
    }
    try {
      db.exec(translated);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error("sqlite migration " + file + " failed: " + message + " :: " + translated.slice(0, 200));
    }
  }
}
