// 職種・部署の選択肢（オンライン / CPU / イベントの各モードと管理画面で共通）。
// 管理画面で追加・名前の変更・色・並び順・削除ができる。
//
// 受験記録（users / scores / tournament_scores）には職種を「名前の文字列」で保存しているため、
// 名前を変えたときは既存の記録の職種名も一緒に変える（集計が旧名と新名に分かれないように）。
// 削除しても既存の記録の職種名は残る（選択肢から消えるだけ）。

// 初回起動時に入れる職種（これまでコードに直書きしていたもの）
export const DEFAULT_JOB_TYPES = [
  { name: 'CL', color: '#ff9800' },
  { name: 'JAVA', color: '#2196f3' },
  { name: 'ML', color: '#4caf50' },
  { name: 'FR', color: '#e91e63' },
  { name: 'QA', color: '#9c27b0' },
  { name: '総務人事部', color: '#00897b' },
  { name: '管理部', color: '#5c6bc0' },
  { name: '人材開発部', color: '#8d6e63' },
  { name: '育成部', color: '#43a047' },
  { name: '採用部', color: '#d81b60' },
  { name: 'マーケティング部', color: '#fb8c00' },
  { name: '事業戦略推進部', color: '#3949ab' },
  { name: '営業推進部', color: '#00acc1' },
  { name: '第一営業部', color: '#7cb342' },
  { name: '第二営業部', color: '#c0ca33' },
  { name: '第三営業部（ITソリューション課）', color: '#6d4c41' },
  { name: '第三営業部（BP1課）', color: '#ad1457' },
  { name: '第三営業部（BP2課）', color: '#4527a0' },
];

export const MAX_JOB_NAME_LENGTH = 30;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * 管理画面から送られた職種の一覧を検証する。
 * list: [{ id?: number, name: string, color: string }]（この並び順で保存する）
 * 戻り値: { ok: true, list } | { ok: false, error }
 */
export function validateJobTypes(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: '職種を 1 つ以上登録してください。' };
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!name) return { ok: false, error: '職種名が空の行があります。' };
    if (name.length > MAX_JOB_NAME_LENGTH) {
      return { ok: false, error: `職種名は ${MAX_JOB_NAME_LENGTH} 文字以内にしてください（「${name.slice(0, 10)}…」）。` };
    }
    if (/[<>]/.test(name)) return { ok: false, error: `職種名に < > は使えません（「${name}」）。` };
    if (seen.has(name)) return { ok: false, error: `「${name}」が重複しています。` };
    seen.add(name);
    const color = typeof item?.color === 'string' && COLOR_RE.test(item.color) ? item.color.toLowerCase() : '#888888';
    const id = Number.isInteger(item?.id) ? item.id : null;
    out.push({ id, name, color });
  }
  return { ok: true, list: out };
}

/** テーブルが空なら初期の職種を入れる（初回起動時だけ） */
export async function seedJobTypes(db) {
  const row = await db.get('SELECT COUNT(*) AS count FROM job_types');
  if (row.count > 0) return;
  for (const [i, j] of DEFAULT_JOB_TYPES.entries()) {
    await db.run('INSERT INTO job_types (name, color, sort_order) VALUES (?, ?, ?)', [j.name, j.color, i]);
  }
}

/** 並び順どおりの職種の一覧 [{ id, name, color }] */
export async function loadJobTypes(db) {
  return db.all('SELECT id, name, color FROM job_types ORDER BY sort_order, id');
}

/** 職種ごとの使用数（管理画面で「登録ユーザー N 人」を出す・削除の確認に使う） */
export async function countJobTypeUsage(db) {
  const users = await db.all('SELECT job_type, COUNT(*) AS n FROM users GROUP BY job_type');
  const out = {};
  for (const r of users) out[r.job_type] = r.n;
  return out;
}

/**
 * 職種の一覧をまとめて保存する（追加・名前の変更・色・並び順・削除）。
 * 名前を変えた職種は、users / scores / tournament_scores の職種名も新しい名前に変える。
 * validated: validateJobTypes の結果の list
 * 戻り値: { renames: [{ from, to }] }（rankings.json など DB 以外の更新に使う）
 */
export async function saveJobTypes(db, validated) {
  const current = await loadJobTypes(db);
  const byId = new Map(current.map(j => [j.id, j]));
  const keepIds = new Set(validated.filter(j => j.id !== null && byId.has(j.id)).map(j => j.id));
  const renames = [];

  await db.run('BEGIN TRANSACTION');
  try {
    // 消された職種を先に削除（名前の付け替えで UNIQUE 制約にぶつからないように）
    for (const j of current) {
      if (!keepIds.has(j.id)) await db.run('DELETE FROM job_types WHERE id = ?', [j.id]);
    }
    // 名前を変える職種は、いったん仮の名前にしてから付け直す（A↔B の入れ替えにも対応）
    for (const j of validated) {
      const old = j.id !== null ? byId.get(j.id) : null;
      if (old && old.name !== j.name) {
        await db.run('UPDATE job_types SET name = ? WHERE id = ?', [`__renaming_${j.id}`, j.id]);
      }
    }
    for (const [i, j] of validated.entries()) {
      const old = j.id !== null ? byId.get(j.id) : null;
      if (old) {
        await db.run('UPDATE job_types SET name = ?, color = ?, sort_order = ? WHERE id = ?',
          [j.name, j.color, i, j.id]);
        if (old.name !== j.name) renames.push({ from: old.name, to: j.name });
      } else {
        await db.run('INSERT INTO job_types (name, color, sort_order) VALUES (?, ?, ?)', [j.name, j.color, i]);
      }
    }
    // 既存の記録の職種名を付け替える（入れ替えでも混ざらないよう、仮の名前を経由する）
    for (const [k, r] of renames.entries()) {
      for (const table of ['users', 'scores', 'tournament_scores']) {
        await db.run(`UPDATE ${table} SET job_type = ? WHERE job_type = ?`, [`__renaming_${k}`, r.from]);
      }
    }
    for (const [k, r] of renames.entries()) {
      for (const table of ['users', 'scores', 'tournament_scores']) {
        await db.run(`UPDATE ${table} SET job_type = ? WHERE job_type = ?`, [r.to, `__renaming_${k}`]);
      }
    }
    await db.run('COMMIT');
  } catch (err) {
    await db.run('ROLLBACK');
    throw err;
  }
  return { renames };
}

/** rankings.json（CPU 対戦のランキング）の職種名を付け替える。変えた件数を返す */
export function renameJobTypesInRankings(rankings, renames) {
  if (!rankings || typeof rankings !== 'object' || renames.length === 0) return 0;
  const map = new Map(renames.map(r => [r.from, r.to]));
  let changed = 0;
  const walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v && typeof v === 'object') {
      if (typeof v.jobType === 'string' && map.has(v.jobType)) { v.jobType = map.get(v.jobType); changed++; }
      Object.values(v).forEach(walk);
    }
  };
  walk(rankings);
  return changed;
}
