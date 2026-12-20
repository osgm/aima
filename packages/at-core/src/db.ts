import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export function openDatabase(dataDir: string): Database.Database {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "aima.db");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  migrate(db);
  return db;
}

function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS node_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      peer_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      roles_json TEXT NOT NULL,
      tags_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS missions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      intent TEXT NOT NULL,
      acceptance_json TEXT NOT NULL,
      state TEXT NOT NULL,
      lead_peer_id TEXT NOT NULL,
      plan_version INTEGER NOT NULL DEFAULT 0,
      repo_ref TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS work_orders (
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL REFERENCES missions(id),
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      assigned_role TEXT,
      assignee_peer_id TEXT,
      deps_json TEXT NOT NULL,
      required_tags_json TEXT NOT NULL,
      est_tokens INTEGER,
      status TEXT NOT NULL,
      result_summary TEXT,
      branch TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_work_orders_mission ON work_orders(mission_id);

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      invite_code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS team_members (
      team_id TEXT NOT NULL REFERENCES teams(id),
      peer_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (team_id, peer_id)
    );

    CREATE TABLE IF NOT EXISTS member_policy (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      policy_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  applyMigrations(db);
}

function applyMigrations(db: Database.Database): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version < 2) {
    const cols = db.prepare(`PRAGMA table_info(work_orders)`).all() as {
      name: string;
    }[];
    if (!cols.some((c) => c.name === "last_progress_at")) {
      db.exec(`ALTER TABLE work_orders ADD COLUMN last_progress_at TEXT`);
    }
    db.pragma("user_version = 2");
    db.prepare(
      `INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (2, ?)`,
    ).run(new Date().toISOString());
  }
  if (version < 3) {
    const mcols = db.prepare(`PRAGMA table_info(missions)`).all() as {
      name: string;
    }[];
    if (!mcols.some((c) => c.name === "record_space_ref")) {
      db.exec(`ALTER TABLE missions ADD COLUMN record_space_ref TEXT`);
    }
    if (!mcols.some((c) => c.name === "record_space_git_remote")) {
      db.exec(`ALTER TABLE missions ADD COLUMN record_space_git_remote TEXT`);
    }
    db.pragma("user_version = 3");
    db.prepare(
      `INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (3, ?)`,
    ).run(new Date().toISOString());
  }
  if (version < 4) {
    const tcols = db.prepare(`PRAGMA table_info(teams)`).all() as {
      name: string;
    }[];
    if (!tcols.some((c) => c.name === "designated_lead_mode")) {
      db.exec(
        `ALTER TABLE teams ADD COLUMN designated_lead_mode INTEGER NOT NULL DEFAULT 0`,
      );
    }
    if (!tcols.some((c) => c.name === "created_by_peer_id")) {
      db.exec(`ALTER TABLE teams ADD COLUMN created_by_peer_id TEXT`);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS team_dispatch_leads (
        team_id TEXT NOT NULL REFERENCES teams(id),
        peer_id TEXT NOT NULL,
        added_at TEXT NOT NULL,
        PRIMARY KEY (team_id, peer_id)
      );
    `);
    const mcols = db.prepare(`PRAGMA table_info(missions)`).all() as {
      name: string;
    }[];
    if (!mcols.some((c) => c.name === "team_id")) {
      db.exec(`ALTER TABLE missions ADD COLUMN team_id TEXT`);
    }
    db.pragma("user_version = 4");
    db.prepare(
      `INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (4, ?)`,
    ).run(new Date().toISOString());
  }
  if (version < 5) {
    const wcols = db.prepare(`PRAGMA table_info(work_orders)`).all() as {
      name: string;
    }[];
    if (!wcols.some((c) => c.name === "priority")) {
      db.exec(
        `ALTER TABLE work_orders ADD COLUMN priority INTEGER NOT NULL DEFAULT 0`,
      );
    }
    db.pragma("user_version = 5");
    db.prepare(
      `INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (5, ?)`,
    ).run(new Date().toISOString());
  }
}