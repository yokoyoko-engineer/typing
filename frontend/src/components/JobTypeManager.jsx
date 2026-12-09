import React, { useState, useEffect } from 'react';

const API = '/admin/api/job-types';
const MAX_NAME = 30;

// 職種・部署の選択肢を管理する（追加・名前の変更・色・並び順・削除）。
// 編集してから「保存」1 回でまとめて反映する。名前を変えると既存のユーザー・スコアの職種名も変わる。
export default function JobTypeManager({ onSaved }) {
  const [saved, setSaved] = useState(null);   // サーバに保存されている一覧 [{ id, name, color }]
  const [rows, setRows] = useState([]);       // 編集中の一覧（id が null は新規）
  const [usage, setUsage] = useState({});     // 職種名 → 登録ユーザー数
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'ok' | 'error', text }

  const apply = (data) => {
    setSaved(data.jobTypes);
    setRows(data.jobTypes.map(j => ({ ...j })));
    setUsage(data.usage || {});
  };

  useEffect(() => {
    let stale = false;
    fetch(API)
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => { if (!stale) apply(data); })
      .catch(err => {
        console.error(err);
        if (!stale) setMessage({ type: 'error', text: '職種の一覧を取得できませんでした。' });
      });
    return () => { stale = true; };
  }, []);

  const savedById = new Map((saved || []).map(j => [j.id, j]));
  const removed = (saved || []).filter(j => !rows.some(r => r.id === j.id));
  const renamed = rows.filter(r => r.id !== null && savedById.get(r.id) && savedById.get(r.id).name !== r.name.trim());
  const dirty = saved && (removed.length > 0 || rows.length !== saved.length || rows.some((r, i) => {
    const s = saved[i];
    return !s || s.id !== r.id || s.name !== r.name.trim() || s.color !== r.color;
  }));

  const update = (i, patch) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };
  const remove = (i) => setRows(rows.filter((_, k) => k !== i));

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    if (rows.some(r => r.name.trim() === name)) {
      setMessage({ type: 'error', text: `「${name}」はすでにあります。` });
      return;
    }
    // 新しい行は名前を編集しても入力欄が作り直されないよう、名前と無関係なキーを持たせる
    setRows([...rows, { id: null, key: `new-${Date.now()}-${rows.length}`, name, color: '#607d8b' }]);
    setNewName('');
    setMessage(null);
  };

  const save = async () => {
    // 取り消しにくい変更（名前の変更・登録ユーザーがいる職種の削除）は内容を確認してから保存する
    const notes = [];
    if (renamed.length > 0) {
      notes.push('【名前の変更】既存のユーザー・スコア・ランキングの職種名も新しい名前に変わります。');
      renamed.forEach(r => notes.push(`  ${savedById.get(r.id).name} → ${r.name.trim()}`));
    }
    const removedInUse = removed.filter(j => usage[j.name] > 0);
    if (removedInUse.length > 0) {
      notes.push('【削除】次の職種には登録ユーザーがいます。削除しても、そのユーザーとスコアの職種名は残ります（選択肢からは消えます）。');
      removedInUse.forEach(j => notes.push(`  ${j.name}（${usage[j.name]} 人）`));
    }
    if (notes.length > 0 && !window.confirm(`${notes.join('\n')}\n\n保存しますか？`)) return;

    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(API, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobTypes: rows.map(r => ({ id: r.id, name: r.name, color: r.color })) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || '保存できませんでした。' });
        return;
      }
      apply(data);
      setMessage({ type: 'ok', text: `保存しました（${data.jobTypes.length} 件）。各画面の選択肢にすぐ反映されます。` });
      onSaved?.(data.jobTypes, data.renames || []);
    } catch (err) {
      console.error(err);
      setMessage({ type: 'error', text: '保存できませんでした。もう一度お試しください。' });
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setRows((saved || []).map(j => ({ ...j })));
    setMessage(null);
  };

  const cell = { padding: '6px 8px', borderBottom: '1px solid #eee', verticalAlign: 'middle' };
  const smallBtn = { padding: '4px 10px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' };

  return (
    <div style={{ background: '#fff', padding: '25px', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)', border: '1px solid #eaeaea', marginBottom: '30px', textAlign: 'left' }}>
      <h2 style={{ color: '#2c3e50', marginTop: 0, borderBottom: '2px solid #5c6bc0', paddingBottom: '10px', fontSize: '1.4em' }}>
        🏷️ 職種の管理
      </h2>
      <p style={{ color: '#666', fontSize: '0.9em', lineHeight: '1.6', marginTop: 0 }}>
        オンライン・CPU・イベントの各モードと管理画面で選べる職種です。名前・色・並び順を編集し、追加・削除してから「保存」を押すとまとめて反映されます。
        名前を変えると、既存のユーザーとスコアの職種名も新しい名前に変わります。
      </p>

      {message && (
        <p role={message.type === 'error' ? 'alert' : 'status'}
           style={{ margin: '0 0 12px', padding: '8px 12px', borderRadius: '6px', fontWeight: 'bold',
             background: message.type === 'error' ? '#ffebee' : '#e8f5e9', color: message.type === 'error' ? '#c62828' : '#2e7d32' }}>
          {message.text}
        </p>
      )}

      {saved && (
        <>
          <div style={{ maxHeight: '360px', overflowY: 'auto', border: '1px solid #eee', borderRadius: '8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.95em' }}>
              <thead style={{ position: 'sticky', top: 0, background: '#f5f5f5', zIndex: 1 }}>
                <tr>
                  <th style={{ ...cell, width: '3em', textAlign: 'center' }}>順</th>
                  <th style={{ ...cell, width: '4em' }}>色</th>
                  <th style={{ ...cell, textAlign: 'left' }}>職種名</th>
                  <th style={{ ...cell, width: '7em', textAlign: 'right' }}>登録ユーザー</th>
                  <th style={{ ...cell, width: '13em' }}></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const old = r.id !== null ? savedById.get(r.id) : null;
                  const isNew = r.id === null;
                  const isRenamed = old && old.name !== r.name.trim();
                  return (
                    <tr key={r.id ?? r.key} style={{ background: isNew ? '#f1f8e9' : isRenamed ? '#fff8e1' : '#fff' }}>
                      <td style={{ ...cell, textAlign: 'center', color: '#888', fontVariantNumeric: 'tabular-nums' }}>{i + 1}</td>
                      <td style={cell}>
                        <input type="color" value={r.color} aria-label={`${r.name} の色`}
                               onChange={e => update(i, { color: e.target.value })}
                               style={{ width: '36px', height: '28px', padding: 0, border: 'none', background: 'none', cursor: 'pointer' }} />
                      </td>
                      <td style={cell}>
                        <input type="text" value={r.name} maxLength={MAX_NAME} aria-label="職種名"
                               onChange={e => update(i, { name: e.target.value })}
                               style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: '1px solid #ccc', borderRadius: '4px' }} />
                        {isRenamed && <div style={{ fontSize: '0.8em', color: '#a15c00', marginTop: '2px' }}>変更前: {old.name}</div>}
                        {isNew && <div style={{ fontSize: '0.8em', color: '#558b2f', marginTop: '2px' }}>追加（未保存）</div>}
                      </td>
                      <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#555' }}>
                        {isNew ? '—' : `${usage[old?.name] || 0} 人`}
                      </td>
                      <td style={{ ...cell, whiteSpace: 'nowrap', textAlign: 'right' }}>
                        <button type="button" style={smallBtn} onClick={() => move(i, -1)} disabled={i === 0} aria-label="上へ">▲</button>{' '}
                        <button type="button" style={smallBtn} onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="下へ">▼</button>{' '}
                        <button type="button" style={{ ...smallBtn, color: '#c62828', borderColor: '#ef9a9a' }} onClick={() => remove(i)}>削除</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {removed.length > 0 && (
            <p style={{ margin: '10px 0 0', fontSize: '0.9em', color: '#c62828' }}>
              削除予定（未保存）: {removed.map(j => `${j.name}${usage[j.name] ? `（${usage[j.name]} 人）` : ''}`).join('、')}
            </p>
          )}

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginTop: '14px' }}>
            <input type="text" value={newName} maxLength={MAX_NAME} placeholder="追加する職種名"
                   onChange={e => setNewName(e.target.value)}
                   onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }}
                   style={{ padding: '8px 10px', border: '1px solid #ccc', borderRadius: '6px', minWidth: '220px' }} />
            <button type="button" onClick={add} disabled={!newName.trim()}
                    style={{ padding: '8px 16px', border: 'none', borderRadius: '6px', background: '#7cb342', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}>
              ＋ 追加
            </button>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={discard} disabled={!dirty || saving}
                    style={{ padding: '8px 16px', border: '1px solid #ccc', borderRadius: '6px', background: '#fff', cursor: dirty ? 'pointer' : 'default' }}>
              編集内容を破棄
            </button>
            <button type="button" onClick={save} disabled={!dirty || saving}
                    style={{ padding: '8px 22px', border: 'none', borderRadius: '6px', fontWeight: 'bold',
                      background: dirty ? '#5c6bc0' : '#c5cae9', color: '#fff', cursor: dirty ? 'pointer' : 'default' }}>
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
