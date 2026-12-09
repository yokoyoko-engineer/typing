import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import { seedJobTypes } from './jobTypes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbDir = path.join(__dirname, 'data');
const dbPath = path.join(dbDir, 'database.sqlite');

let dbPromise = null;

export async function getDb() {
  if (dbPromise) return dbPromise;

  // 起動直後に同時に呼ばれると接続が複数開いて SQLITE_BUSY になるので、
  // await の前に dbPromise を設定して全員で 1 つの接続を共有する
  dbPromise = fs.mkdir(dbDir, { recursive: true }).catch((err) => {
    console.error("Failed to create data directory:", err);
  }).then(() => open({
    filename: dbPath,
    driver: sqlite3.Database
    })).then(async (db) => {
    await db.exec(`PRAGMA journal_mode = WAL;`);
    await db.exec(`PRAGMA busy_timeout = 5000;`);
    await db.exec(`
      CREATE TABLE IF NOT EXISTS scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        score REAL NOT NULL,
        play_date TEXT NOT NULL
      );
      
      CREATE TABLE IF NOT EXISTS tournaments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        date TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tournament_scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tournament_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        score REAL NOT NULL,
        FOREIGN KEY (tournament_id) REFERENCES tournaments(id)
      );

      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        job_type TEXT NOT NULL,
        cohort TEXT NOT NULL
      );

      -- イベント参加時に本人が入力した氏名（社員番号ごとに最新の 1 件）。
      -- 個人情報なので、表示はイベント画面のランキング・結果表（社内 IP の socket）と
      -- 管理画面（管理者 IP + Basic 認証）に限る。
      -- ログ・rankings.json・git には出さない。
      CREATE TABLE IF NOT EXISTS player_names (
        user_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- イベントの毎週自動開始の予約（曜日・時刻は日本時間）
      CREATE TABLE IF NOT EXISTS tournament_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        day_of_week INTEGER NOT NULL,   -- 0=日 1=月 ... 6=土
        hour INTEGER NOT NULL,
        minute INTEGER NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_key TEXT,              -- 最後に処理した回 'YYYY-MM-DD HH:MM'（二重開始防止）
        last_result TEXT,               -- started / skipped_active / skipped_empty / error
        last_run_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- 管理画面から追加した出題文（プログラムに書かれた問題に足して出題する）
      CREATE TABLE IF NOT EXISTS custom_words (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        genre TEXT NOT NULL,
        text TEXT NOT NULL,
        ruby TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (genre, text)
      );

      -- CPU 対戦のカテゴリ選択画面で隠すカテゴリ（行がなければ表示）
      CREATE TABLE IF NOT EXISTS cpu_hidden_categories (
        category TEXT PRIMARY KEY
      );

      -- 職種・部署の選択肢（管理画面で追加・変更・削除。初回起動時に既定の職種を入れる）
      CREATE TABLE IF NOT EXISTS job_types (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL DEFAULT '#888888',
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      -- 管理画面で変える設定（key ごとに JSON で保存。例: cheer = にぎやかしの設定、tournament = イベントの時間）
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_scores_user_id ON scores(user_id);
      CREATE INDEX IF NOT EXISTS idx_scores_score ON scores(score);
      CREATE INDEX IF NOT EXISTS idx_scores_play_date ON scores(play_date);
      CREATE INDEX IF NOT EXISTS idx_tournament_scores_tid ON tournament_scores(tournament_id);
      CREATE INDEX IF NOT EXISTS idx_tournament_scores_user_id ON tournament_scores(user_id);
      CREATE INDEX IF NOT EXISTS idx_tournament_scores_score ON tournament_scores(score);
      CREATE INDEX IF NOT EXISTS idx_users_cohort ON users(cohort);
    `);
    
    // Initialize users table with COHORT_202604 data if empty
    try {
      const userCount = await db.get(`SELECT COUNT(*) as count FROM users`);
      if (userCount.count === 0) {
        const COHORT_202604 = {
          CL: [3319, 5905, 5906, 5907, 5908, 5909, 5910, 5911, 5912, 5913, 5914, 5915, 5916, 5917, 5918, 5919, 5920, 5921, 5922, 5923, 5924, 5944, 5964, 5980, 5981],
          JAVA: [5887, 5888, 5889, 5890, 5891, 5892, 5893, 5894, 5895, 5896, 5897, 5898, 5899, 5900, 5901, 5902, 5903, 5904, 5961],
          ML: [5925, 5926, 5927, 5928, 5929, 5930, 5931, 5932, 5933, 5934, 5935, 5936, 5937, 5938, 5939, 5940, 5941, 5942, 5943, 5962, 5963],
          QA: [5945, 5946, 5947, 5948, 5949, 5950, 5951, 5978, 5979, 5982],
          FR: [5952, 5953, 5954, 5955, 5956, 5957, 5958, 5959, 5960]
        };
        await db.run('BEGIN TRANSACTION');
        const stmt = await db.prepare(`INSERT INTO users (user_id, job_type, cohort) VALUES (?, ?, ?)`);
        for (const [job, ids] of Object.entries(COHORT_202604)) {
          for (const id of ids) {
            await stmt.run([id.toString(), job, '202604']);
          }
        }
        await stmt.finalize();
        await db.run('COMMIT');
        console.log('Initialized users table with COHORT_202604 data');
      }
    } catch (err) {
      console.error("Failed to initialize users table:", err);
    }
    
    // Add job_type column for backward compatibility
    try {
      await db.exec(`ALTER TABLE scores ADD COLUMN job_type TEXT DEFAULT ''`);
    } catch (err) {
      // Ignore error if column already exists
    }

    try {
      await db.exec(`ALTER TABLE tournament_scores ADD COLUMN job_type TEXT DEFAULT ''`);
    } catch (err) {
      // Ignore error if column already exists
    }

    // 職種の選択肢が未登録なら、これまでコードに直書きしていた職種を入れる
    await seedJobTypes(db);

    return db;
  });

  return dbPromise;
}
