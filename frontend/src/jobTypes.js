// 職種・部署の選択肢（オンライン / CPU / イベントの各モードと管理画面で共通）。
// 一覧は管理画面で追加・変更・削除でき、サーバから socket（'jobTypes'）で配られる。
// ここにあるのはサーバから届くまでの間に使う既定値（サーバ側 backend/jobTypes.js と同じ内容）。
import { useState, useEffect } from 'react';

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

// 職種名だけの一覧（選択肢用）
export const JOB_TYPES = DEFAULT_JOB_TYPES.map(j => j.name);

// 職種名 → 色 の対応表。一覧にない職種（削除済みなど）は呼び出し側で灰色にする
export function jobColorMap(list) {
  const map = {};
  for (const j of list) map[j.name] = j.color;
  return map;
}

// 職種の選択状態。選んでいた職種が管理画面で削除・改名されたら、一覧の先頭に切り替える
export function useJobTypeSelection(jobTypes, initial = 'CL') {
  const [jobType, setJobType] = useState(initial);
  useEffect(() => {
    if (jobTypes.length > 0 && !jobTypes.includes(jobType)) setJobType(jobTypes[0]);
  }, [jobTypes, jobType]);
  return [jobType, setJobType];
}
