#!/usr/bin/env node
// Offline-capable Prisma migration runner backed by Prisma's official
// `@prisma/schema-engine-wasm` (same engine build as `prisma@7.10.1`).
//
// Standard environments with access to `binaries.prisma.sh` should keep using
// `npx prisma migrate deploy` / `npx prisma migrate dev`. Sandboxed/offline
// environments can run:
//   node scripts/migrate-wasm.mjs deploy
//   node scripts/migrate-wasm.mjs status
//
// Safety: refuses remote *.neon.tech hosts unless ALLOW_REMOTE_MIGRATE=1 is set.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SchemaEngine } from "@prisma/schema-engine-wasm";
import { PrismaPg } from "@prisma/adapter-pg";
import { bindMigrationAwareSqlAdapterFactory } from "@prisma/driver-adapter-utils";

globalThis.PRISMA_WASM_PANIC_REGISTRY = {
  message: "",
  get() {
    return this.message;
  },
  set_message(value) {
    this.message = `RuntimeError: ${value}`;
  },
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "..");
const migrationsDir = path.join(backendDir, "prisma", "migrations");
const schemaPath = path.join(backendDir, "prisma", "schema.prisma");

const [command = "deploy", migrationName] = process.argv.slice(2);
const databaseUrl = (process.env.DATABASE_URL ?? "").trim();
if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

let hostname = "";
try {
  hostname = new URL(databaseUrl).hostname;
} catch {
  console.error("DATABASE_URL is not a valid URL.");
  process.exit(1);
}
if (hostname.endsWith(".neon.tech") && process.env.ALLOW_REMOTE_MIGRATE !== "1") {
  console.error(
    `Refusing to run migrate-wasm against remote host ${hostname}. ` +
      "Use an isolated local PostgreSQL instance (or set ALLOW_REMOTE_MIGRATE=1 explicitly).",
  );
  process.exit(1);
}
console.log(`[migrate-wasm] command=${command} host=${hostname}`);

const schemaContent = fs.readFileSync(schemaPath, "utf8");

// @prisma/adapter-pg's default executeScript splits naively on ";", which
// breaks SQL comments/dollar-quoted bodies containing semicolons. Postgres'
// simple query protocol accepts multi-statement scripts atomically in one call.
function withWholeScriptExecute(adapter) {
  if (adapter?.client && typeof adapter.client.query === "function") {
    const client = adapter.client;
    const originalQuery = client.query.bind(client);
    // Schema-engine introspection reads pg_catalog columns of internal type
    // "char" (OID 18); pg already decodes them as strings, so present as TEXT.
    client.query = async (...args) => {
      const result = await originalQuery(...args);
      for (const res of Array.isArray(result) ? result : [result]) {
        if (res?.fields) {
          for (const field of res.fields) {
            if (field.dataTypeID === 18) field.dataTypeID = 25;
          }
        }
      }
      return result;
    };
    adapter.executeScript = async (script) => {
      try {
        await originalQuery(script);
      } catch (error) {
        adapter.onError(error);
      }
    };
  }
  return adapter;
}

const parsedUrl = new URL(databaseUrl);
const sslmode = parsedUrl.searchParams.get("sslmode");
// Pass discrete fields (not connectionString) so @prisma/adapter-pg's
// connectToShadowDb() can override `database` for the ephemeral shadow DB.
const rawFactory = new PrismaPg({
  host: parsedUrl.hostname,
  port: parsedUrl.port ? Number(parsedUrl.port) : 5432,
  user: decodeURIComponent(parsedUrl.username),
  password: decodeURIComponent(parsedUrl.password),
  database: decodeURIComponent(parsedUrl.pathname.replace(/^\//, "")),
  ...(sslmode && sslmode !== "disable" ? { ssl: { rejectUnauthorized: false } } : {}),
});
const factory = {
  provider: rawFactory.provider,
  adapterName: rawFactory.adapterName,
  connect: async () => withWholeScriptExecute(await rawFactory.connect()),
  connectToShadowDb: async () => withWholeScriptExecute(await rawFactory.connectToShadowDb()),
};
const boundFactory = bindMigrationAwareSqlAdapterFactory(factory);

function loadMigrationsList() {
  const migrationDirectories = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((name) => {
      const sqlPath = path.join(migrationsDir, name, "migration.sql");
      return {
        path: name,
        migrationFile: fs.existsSync(sqlPath)
          ? {
              path: "migration.sql",
              content: { tag: "ok", value: fs.readFileSync(sqlPath, "utf8") },
            }
          : { path: "migration.sql", content: { tag: "error", value: "migration.sql not found" } },
      };
    });
  const lockPath = path.join(migrationsDir, "migration_lock.toml");
  return {
    baseDir: migrationsDir,
    lockfile: {
      path: "migration_lock.toml",
      content: fs.existsSync(lockPath) ? fs.readFileSync(lockPath, "utf8") : null,
    },
    shadowDbInitScript: "",
    migrationDirectories,
  };
}

function timestampPrefix() {
  return new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

const engine = await SchemaEngine.new(
  { datamodels: [["schema.prisma", schemaContent]] },
  () => undefined,
  boundFactory,
);

try {
  if (command === "deploy") {
    const res = await engine.applyMigrations({
      migrationsList: loadMigrationsList(),
      filters: { externalTables: [], externalEnums: [] },
    });
    console.log(
      res.appliedMigrationNames.length > 0
        ? `Applied migrations:\n  - ${res.appliedMigrationNames.join("\n  - ")}`
        : "No pending migrations. Database is up to date.",
    );
  } else if (command === "status") {
    const res = await engine.diagnoseMigrationHistory({
      migrationsList: loadMigrationsList(),
      optInToShadowDatabase: false,
      filters: { externalTables: [], externalEnums: [] },
    });
    console.log(JSON.stringify(res, null, 2));
  } else {
    throw new Error(`Unknown command: ${command}. Use deploy | status.`);
  }
} finally {
  engine.free();
}
