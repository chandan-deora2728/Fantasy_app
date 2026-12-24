import { useState } from 'react';

export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2.5 select-none shrink-0 whitespace-nowrap">
      <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="36" height="36" rx="10" fill="#2563EB" />
        <path
          d="M12 26L26 12M20 12h6v6"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="14" cy="14" r="3" fill="#4ADE80" />
      </svg>
      <span className="font-display text-xl font-extrabold tracking-tight text-[#172033]">
        FANTASY <span className="text-[#2563EB]">XI</span>
      </span>
    </span>
  );
}

/**
 * Renders verified team logo URL when supplied by CricAPI, otherwise clean monogram badge.
 * Never displays fabricated/placeholder stock crests.
 */
export function TeamBadge({
  short,
  name,
  logoUrl,
  size = 'md',
}: {
  short: string;
  name?: string;
  logoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dim =
    size === 'sm'
      ? 'w-8 h-8 text-[10px]'
      : size === 'lg'
      ? 'w-14 h-14 text-sm'
      : 'w-11 h-11 text-xs';

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={name || short}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dim} rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-xl bg-slate-100 border border-slate-200 font-display font-bold text-[#172033] flex items-center justify-center shrink-0`}
      title={name || short}
    >
      {short.slice(0, 3).toUpperCase()}
    </div>
  );
}

/**
 * Renders verified player photo ONLY when provided by Cricket Data API.
 * Otherwise displays a clean initials avatar (no AI/fake player images).
 */
export function PlayerAvatar({
  imageUrl,
  name,
  size = 'md',
}: {
  imageUrl?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dim =
    size === 'sm' ? 'w-9 h-9 text-xs' : size === 'lg' ? 'w-14 h-14 text-base' : 'w-11 h-11 text-xs';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dim} rounded-xl object-cover object-top bg-slate-100 border border-slate-200 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-xl bg-blue-50 border border-blue-100 text-[#2563EB] font-display font-bold flex items-center justify-center shrink-0`}
      title="Player image not supplied by API"
    >
      {initials || '?'}
    </div>
  );
}

export function UserAvatar({
  username,
  avatarUrl,
  size = 'md',
}: {
  username: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dim =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-16 h-16 text-xl' : 'w-10 h-10 text-sm';
  const initials = username.slice(0, 2).toUpperCase();

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={username}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dim} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-full bg-blue-600 text-white font-display font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}
