import { useState, type FormEvent } from 'react';
import {
  UserCheck,
  Trophy,
  Users,
  Calendar,
  Save,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import { UserAvatar } from './TeamAvatar';
import type { MeDashboardPayload, UserProfile } from '../../fantasyTypes';

interface ProfileViewProps {
  dashboard: MeDashboardPayload;
  onRefresh: () => Promise<void>;
  onUserUpdate: (u: UserProfile) => void;
  onOpenMatch: (matchId: number) => void;
}

export function ProfileView({
  dashboard,
  onRefresh,
  onUserUpdate,
  onOpenMatch,
}: ProfileViewProps) {
  const [username, setUsername] = useState(dashboard.user.username);
  const [avatarUrl, setAvatarUrl] = useState(dashboard.user.avatarUrl ?? '');
  const [bio, setBio] = useState(dashboard.profile?.bio ?? '');
  const [favoriteTeam, setFavoriteTeam] = useState(dashboard.profile?.favoriteTeam ?? '');
  const [preferredFormat, setPreferredFormat] = useState<string>(
    dashboard.profile?.preferredFormat ?? 'T20'
  );
  const [emailNotifications, setEmailNotifications] = useState<boolean>(
    dashboard.profile?.emailNotifications ?? true
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          username,
          avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
          bio: bio.trim() ? bio.trim() : null,
          favoriteTeam: favoriteTeam.trim() ? favoriteTeam.trim() : null,
          preferredFormat,
          emailNotifications,
        }),
      });
      onUserUpdate(res.user);
      setMsg({ type: 'ok', text: 'Profile updated successfully.' });
      await onRefresh();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <UserAvatar
            username={dashboard.user.username}
            avatarUrl={dashboard.user.avatarUrl}
            size="lg"
          />
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-2xl font-bold text-[#172033]">
                {dashboard.user.username}
              </h1>
              <span className="text-[11px] font-semibold uppercase tracking-wide rounded-md px-2 py-0.5 bg-blue-50 text-[#2563EB] border border-blue-200">
                {dashboard.user.role}
              </span>
            </div>
            <p className="text-sm text-[#64748B] mt-0.5">{dashboard.user.email}</p>
            <div className="flex items-center gap-3 mt-2 text-xs text-[#64748B]">
              <span className="font-mono-num font-semibold text-[#172033] bg-slate-100 border border-slate-200 rounded px-2 py-0.5">
                ID: {dashboard.user.playerCode}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Joined {new Date(dashboard.user.createdAt).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-center">
            <div className="font-mono-num text-xl font-bold text-[#172033]">
              {dashboard.stats.teamsCreated}
            </div>
            <div className="text-[11px] font-medium text-[#64748B]">Teams</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-center">
            <div className="font-mono-num text-xl font-bold text-[#172033]">
              {dashboard.stats.contestsJoined}
            </div>
            <div className="text-[11px] font-medium text-[#64748B]">Contests</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-center">
            <div className="font-mono-num text-xl font-bold text-[#16A34A]">
              {dashboard.stats.contestsWon}
            </div>
            <div className="text-[11px] font-medium text-[#64748B]">Won</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-center">
            <div className="font-mono-num text-xl font-bold text-[#2563EB]">
              {dashboard.stats.totalPoints}
            </div>
            <div className="text-[11px] font-medium text-[#64748B]">Fantasy Pts</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSave} className="surface-card rounded-2xl p-6 space-y-4 h-fit">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
            <UserCheck className="w-4 h-4 text-[#2563EB]" />
            <h2 className="font-display text-lg font-bold text-[#172033]">Manager Settings</h2>
          </div>

          {msg && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs border ${
                msg.type === 'ok'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {msg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{msg.text}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={28}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-sm text-[#172033] focus:bg-white focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Avatar URL (optional)
            </label>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-sm text-[#172033] focus:bg-white focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bio</label>
            <textarea
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Your fantasy strategy or favorite cricket memory"
              className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-sm text-[#172033] focus:bg-white focus:border-[#2563EB]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Favorite Team
              </label>
              <input
                type="text"
                maxLength={60}
                value={favoriteTeam}
                onChange={(e) => setFavoriteTeam(e.target.value)}
                placeholder="e.g. India"
                className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:bg-white focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format</label>
              <select
                value={preferredFormat}
                onChange={(e) => setPreferredFormat(e.target.value)}
                className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-[#172033] focus:bg-white focus:border-[#2563EB]"
              >
                <option value="T20">T20</option>
                <option value="ODI">ODI</option>
                <option value="TEST">Test</option>
                <option value="ALL">All Formats</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={emailNotifications}
              onChange={(e) => setEmailNotifications(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
            />
            Receive match start and results updates
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        <div className="lg:col-span-2 space-y-6">
          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#2563EB]" />
                <h2 className="font-display text-lg font-bold text-[#172033]">
                  My Contests & Match History
                </h2>
              </div>
              <span className="text-xs font-medium text-[#64748B]">
                {dashboard.myContests.length} entries
              </span>
            </div>

            {dashboard.myContests.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#64748B]">
                You haven&apos;t joined any contests yet. Open a fantasy-enabled upcoming match to
                build your XI.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {dashboard.myContests.map((c) => (
                  <button
                    key={c.entryId}
                    onClick={() => onOpenMatch(c.matchId)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#172033] truncate">
                        {c.contestTitle}
                      </div>
                      <div className="text-xs text-[#64748B] truncate mt-0.5">
                        {c.matchTitle} • Team: <span className="font-medium">{c.teamName}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className="font-mono-num text-sm font-bold text-[#172033]">
                          Rank #{c.rank}
                        </div>
                        <div className="font-mono-num text-xs text-[#64748B]">
                          {c.points} pts
                          {c.rewardPoints > 0 && (
                            <span className="text-[#16A34A] font-semibold">
                              {' '}
                              (+{c.rewardPoints})
                            </span>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#16A34A]" />
                <h2 className="font-display text-lg font-bold text-[#172033]">My Saved Teams</h2>
              </div>
              <span className="text-xs font-medium text-[#64748B]">
                {dashboard.myTeams.length} squads
              </span>
            </div>

            {dashboard.myTeams.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                No fantasy squads saved yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {dashboard.myTeams.map((team) => (
                  <button
                    key={team.id}
                    onClick={() => onOpenMatch(team.matchId)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 transition text-left cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#172033]">{team.name}</div>
                      <div className="text-xs text-[#64748B]">
                        {team.playerIds.length} players • {team.totalCredits} cr used
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num text-sm font-bold text-[#2563EB]">
                        {team.totalPoints} pts
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
