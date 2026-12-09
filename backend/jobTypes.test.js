// node --test backend/jobTypes.test.js
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import {
  DEFAULT_JOB_TYPES, validateJobTypes, seedJobTypes, loadJobTypes, saveJobTypes,
  countJobTypeUsage, renameJobTypesInRankings,
} from './jobTypes.js';

let db;

beforeEach(async () => {
  db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE job_types (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#888888', sort_order INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE users (user_id TEXT PRIMARY KEY, job_type TEXT NOT NULL, cohort TEXT NOT NULL);
    CREATE TABLE scores (id INTEGER PRIMARY KEY, user_id INTEGER, score REAL, play_date TEXT, job_type TEXT);
    CREATE TABLE tournament_scores (id INTEGER PRIMARY KEY, tournament_id INTEGER, user_id TEXT, score REAL, job_type TEXT);
  `);
  await seedJobTypes(db);
});
afterEach(() => db.close());

const names = async () => (await loadJobTypes(db)).map(j => j.name);
const asInput = async () => (await loadJobTypes(db)).map(({ id, name, color }) => ({ id, name, color }));

test('初回は既定の職種 18 件がこの順で入り、2 回目以降は入れ直さない', async () => {
  assert.deepEqual(await names(), DEFAULT_JOB_TYPES.map(j => j.name));
  await seedJobTypes(db);
  assert.equal((await names()).length, DEFAULT_JOB_TYPES.length);
});

test('入力チェック: 空・空白だけ・重複・長すぎ・< > は不可、色が不正なら灰色', () => {
  assert.equal(validateJobTypes([]).ok, false);
  assert.equal(validateJobTypes([{ name: '  ' }]).ok, false);
  assert.equal(validateJobTypes([{ name: 'CL' }, { name: ' CL ' }]).ok, false);
  assert.equal(validateJobTypes([{ name: 'あ'.repeat(31) }]).ok, false);
  assert.equal(validateJobTypes([{ name: '<b>' }]).ok, false);
  const r = validateJobTypes([{ name: ' インフラ ', color: 'red' }]);
  assert.deepEqual(r.list, [{ id: null, name: 'インフラ', color: '#888888' }]);
});

test('追加・削除・並び替え・色の変更がまとめて保存される', async () => {
  const list = await asInput();
  const edited = [
    { ...list[1], color: '#123456' },                 // JAVA を先頭に、色を変更
    list[0],                                          // CL
    { id: null, name: 'インフラ', color: '#00ff00' }, // 追加
    ...list.slice(5),                                 // ML / FR / QA を削除
  ];
  const r = await saveJobTypes(db, validateJobTypes(edited).list);
  assert.deepEqual(r.renames, []);
  const saved = await loadJobTypes(db);
  assert.deepEqual(saved.slice(0, 3).map(j => j.name), ['JAVA', 'CL', 'インフラ']);
  assert.equal(saved[0].color, '#123456');
  assert.ok(!saved.some(j => ['ML', 'FR', 'QA'].includes(j.name)));
  assert.equal(saved.length, DEFAULT_JOB_TYPES.length - 3 + 1);
});

test('名前を変えると、ユーザー・スコア・大会スコアの職種名も変わる', async () => {
  await db.run(`INSERT INTO users VALUES ('5905','QA','202604'), ('5906','CL','202604')`);
  await db.run(`INSERT INTO scores (user_id, score, job_type) VALUES (5905, 100, 'QA'), (5906, 90, 'CL')`);
  await db.run(`INSERT INTO tournament_scores (tournament_id, user_id, score, job_type) VALUES (1, '5905', 50, 'QA')`);
  const list = (await asInput()).map(j => (j.name === 'QA' ? { ...j, name: 'QA（品質保証）' } : j));
  const r = await saveJobTypes(db, validateJobTypes(list).list);
  assert.deepEqual(r.renames, [{ from: 'QA', to: 'QA（品質保証）' }]);
  assert.equal((await db.get(`SELECT job_type FROM users WHERE user_id='5905'`)).job_type, 'QA（品質保証）');
  assert.equal((await db.get(`SELECT job_type FROM scores WHERE user_id=5905`)).job_type, 'QA（品質保証）');
  assert.equal((await db.get(`SELECT job_type FROM tournament_scores WHERE user_id='5905'`)).job_type, 'QA（品質保証）');
  assert.equal((await db.get(`SELECT job_type FROM users WHERE user_id='5906'`)).job_type, 'CL'); // 他は変わらない
});

test('2 つの名前を入れ替えても記録が混ざらない', async () => {
  await db.run(`INSERT INTO users VALUES ('1','CL','x'), ('2','JAVA','x')`);
  const list = (await asInput()).map(j => (j.name === 'CL' ? { ...j, name: 'JAVA' } : j.name === 'JAVA' ? { ...j, name: 'CL' } : j));
  await saveJobTypes(db, validateJobTypes(list).list);
  assert.equal((await db.get(`SELECT job_type FROM users WHERE user_id='1'`)).job_type, 'JAVA');
  assert.equal((await db.get(`SELECT job_type FROM users WHERE user_id='2'`)).job_type, 'CL');
});

test('削除しても既存の記録の職種名は残る', async () => {
  await db.run(`INSERT INTO users VALUES ('1','FR','x')`);
  const list = (await asInput()).filter(j => j.name !== 'FR');
  await saveJobTypes(db, validateJobTypes(list).list);
  assert.ok(!(await names()).includes('FR'));
  assert.equal((await db.get(`SELECT job_type FROM users WHERE user_id='1'`)).job_type, 'FR');
});

test('使用数（登録ユーザー数）を職種ごとに数える', async () => {
  await db.run(`INSERT INTO users VALUES ('1','CL','x'), ('2','CL','x'), ('3','ML','x')`);
  assert.deepEqual(await countJobTypeUsage(db), { CL: 2, ML: 1 });
});

test('CPU 対戦のランキング（rankings.json）の職種名も付け替える', () => {
  const rankings = { 'ことわざ_lv1': [{ username: '1', jobType: 'QA' }, { username: '2', jobType: 'CL' }] };
  assert.equal(renameJobTypesInRankings(rankings, [{ from: 'QA', to: '品証' }]), 1);
  assert.deepEqual(rankings['ことわざ_lv1'].map(r => r.jobType), ['品証', 'CL']);
});
