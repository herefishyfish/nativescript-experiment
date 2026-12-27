const LANGUAGE_COLORS: Readonly<Record<string, string>> = {
  TypeScript: '#3178C6',
  JavaScript: '#F1E05A',
  Rust: '#DEA584',
  Kotlin: '#A97BFF',
  Go: '#00ADD8',
  Python: '#3572A5',
  Swift: '#F05138',
  'C++': '#F34B7D',
  Java: '#B07219',
  Dart: '#00B4AB',
};

export function formatCompactCount(count: number): string {
  if (!Number.isFinite(count) || count < 0) return '0';
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(Math.round(count));
}

export function formatRelativeTime(isoDate: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return 'recently';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

export function languageColor(language: string | null | undefined): string {
  if (!language) return '#8B949E';
  return LANGUAGE_COLORS[language] ?? '#58A6FF';
}

export function githubAvatarUrl(login: string, size = 96): string {
  const clean = encodeURIComponent(login.trim() || 'octocat');
  return `https://avatars.githubusercontent.com/${clean}?s=${size}`;
}
