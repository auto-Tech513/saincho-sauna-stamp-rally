// マイ目標の進捗計算（純粋関数）。目標は利用者が自分で設定する湯数・県数。
export function clampGoalStamps(value) {
  const n = Math.floor(Number(value) || 0);
  return Math.min(9999, Math.max(0, n));
}

export function clampGoalPrefs(value) {
  const n = Math.floor(Number(value) || 0);
  return Math.min(47, Math.max(0, n));
}

export function goalProgress(current, target) {
  const cur = Math.max(0, Math.floor(Number(current) || 0));
  const tgt = Math.max(0, Math.floor(Number(target) || 0));
  if (tgt <= 0) {
    return { current: cur, target: 0, percent: 0, remaining: 0, achieved: false, set: false };
  }
  return {
    current: cur,
    target: tgt,
    percent: Math.min(100, Math.round((cur / tgt) * 100)),
    remaining: Math.max(0, tgt - cur),
    achieved: cur >= tgt,
    set: true,
  };
}
