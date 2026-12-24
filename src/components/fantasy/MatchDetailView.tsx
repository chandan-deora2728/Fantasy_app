import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Users,
  Trophy,
  Plus,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  Info,
  Clock,
  ChevronRight,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import { formatCountdown, parsePrizeStructure } from '../../game/fantasyEngine';
import { PlayerAvatar, TeamBadge, UserAvatar } from './TeamAvatar';
import { TeamBuilderView } from './TeamBuilderView';
import type {
  ContestItem,
  LeaderboardRow,
  MatchDetailPayload,
  UserProfile,
} from '../../fantasyTypes';

interface MatchDetailViewProps {
  matchId: number;
  user: UserProfile | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onUserChanged: () => Promise<void>;
}

type DetailTab = 'contests' | 'teams' | 'leaderboard' | 'squad';

export function MatchDetailView({
  matchId,
  user,
  onBack,
  onRequireAuth,
  onUserChanged,
}: MatchDetailViewProps) {
  const [data, setData] = useState<MatchDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>('contests');
  const [buildingTeam, setBuildingTeam] = useState(false);

  const [selectedContestId, setSelectedContestId] = useState<number | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [lbLoading, setLbLoading] = useState(false);

  // Join contest modal state
  const [joiningContest, setJoiningContest] = useState<ContestItem | null>(null);
  const [joinTeamId, setJoinTeamId] = useState<number | null>(null);

  // Private contest modal / invite code
  const [showCreatePrivate, setShowCreatePrivate] = useState(false);
  const [privateTitle, setPrivateTitle] = useState('Friends League');
  const [privateEntry, setPrivateEntry] = useState(50);
  const [privateSpots, setPrivateSpots] = useState(10);
  const [inviteCodeInput, setInviteCodeInput] = useState('');

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [expandedPlayerId, setExpandedPlayerId] = useState<number | null>(null);

  const loadDetail = useCallback(async () => {
    try {
      const payload = await apiFetch<MatchDetailPayload>(`/api/matches/${matchId}`);
      setData(payload);
      setError(null);
      if (payload.contests.length > 0 && !selectedContestId) {
        setSelectedContestId(payload.contests[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load match details.');
    } finally {
      setLoading(false);
    }
  }, [matchId, selectedContestId]);

  const loadLeaderboard = useCallback(async (contestId: number) => {
    setLbLoading(true);
    try {
      const res = await apiFetch<{ contest: ContestItem; leaderboard: LeaderboardRow[] }>(
        `/api/contests/${contestId}/leaderboard`
      );
      setLeaderboard(res.leaderboard);
    } catch {
      setLeaderboard([]);
    } finally {
      setLbLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (selectedContestId) {
      void loadLeaderboard(selectedContestId);
    }
  }, [selectedContestId, loadLeaderboard]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] });
    socket.emit('join:match', matchId);
    socket.on('scores:updated', () => {
      void loadDetail();
      if (selectedContestId) void loadLeaderboard(selectedContestId);
    });
    socket.on('contest:updated', (payload: { matchId?: number }) => {
      if (payload.matchId === matchId) {
        void loadDetail();
        if (selectedContestId) void loadLeaderboard(selectedContestId);
      }
    });
    return () => {
      socket.emit('leave:match', matchId);
      socket.disconnect();
    };
  }, [matchId, selectedContestId, loadDetail, loadLeaderboard]);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const handleJoinContest = async () => {
    if (!joiningContest || !joinTeamId) return;
    try {
      await apiFetch(`/api/contests/${joiningContest.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ teamId: joinTeamId }),
      });
      setJoiningContest(null);
      showNotice('ok', `Joined ${joiningContest.title}!`);
      await loadDetail();
      await onUserChanged();
      setSelectedContestId(joiningContest.id);
      await loadLeaderboard(joiningContest.id);
      setTab('leaderboard');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Unable to join contest.');
    }
  };

  const handleCreatePrivate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ contest: ContestItem }>('/api/contests/private', {
        method: 'POST',
        body: JSON.stringify({
          matchId,
          title: privateTitle,
          entryPoints: Number(privateEntry),
          maxSpots: Number(privateSpots),
        }),
      });
      setShowCreatePrivate(false);
      showNotice('ok', `Private contest created! Invite code: ${res.contest.inviteCode}`);
      await loadDetail();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not create contest.');
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ contest: ContestItem }>('/api/contests/join-by-code', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: inviteCodeInput }),
      });
      setInviteCodeInput('');
      if (data && data.myTeams.length === 0) {
        showNotice('err', 'Create a fantasy team for this match before joining.');
        return;
      }
      setJoinTeamId(data?.myTeams[0]?.id ?? null);
      setJoiningContest(res.contest);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Invite code not found.');
    }
  };

  if (loading) {
    return (
      <div className="surface-card rounded-2xl p-12 text-center text-sm text-[#64748B]">
        Loading verified match data...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Matches
        </button>
        <div className="surface-card rounded-2xl p-10 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <div className="font-display font-bold text-lg text-[#172033]">
            {error || 'Data currently unavailable.'}
          </div>
        </div>
      </div>
    );
  }

  if (buildingTeam) {
    return (
      <TeamBuilderView
        match={data.match}
        players={data.players}
        scoringRules={data.scoringRules}
        existingTeamCount={data.myTeams.length}
        onCancel={() => setBuildingTeam(false)}
        onSaved={async () => {
          setBuildingTeam(false);
          showNotice('ok', 'Fantasy team saved successfully!');
          await loadDetail();
          setTab('teams');
        }}
      />
    );
  }

  const { match } = data;
  const statusStyles =
    match.status === 'live'
      ? 'bg-red-50 text-red-700 border-red-200'
      : match.status === 'completed'
      ? 'bg-slate-100 text-slate-700 border-slate-200'
      : 'bg-blue-50 text-[#2563EB] border-blue-200';

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#64748B] hover:text-[#172033] transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Matches
        </button>
        {match.apiUpdateTimestamp && (
          <span className="text-xs text-[#64748B] inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            API updated: {new Date(match.apiUpdateTimestamp).toLocaleString()}
          </span>
        )}
      </div>

      {toast && (
        <div
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm border ${
            toast.type === 'ok'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Match Header Scoreboard Card */}
      <div className="surface-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`text-[11px] font-bold uppercase tracking-wide rounded-md px-2.5 py-0.5 border ${statusStyles}`}
            >
              {match.status === 'live' ? 'Live' : match.status === 'completed' ? 'Completed' : 'Upcoming'}
            </span>
            <span className="text-[11px] font-semibold uppercase rounded-md px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-200">
              {match.matchType}
            </span>
            {match.tournament && (
              <span className="text-xs font-medium text-[#64748B]">{match.tournament.name}</span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold">
            <span
              className={`rounded-md px-2 py-0.5 border ${
                match.fantasyEnabled
                  ? 'bg-green-50 text-[#16A34A] border-green-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {match.fantasyEnabled ? 'Fantasy Enabled' : 'Fantasy Unavailable'}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 border ${
                match.hasSquad
                  ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {match.hasSquad ? 'Squad Available' : 'Squad Pending'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-6 py-5">
          <div className="flex items-center gap-3.5">
            <TeamBadge
              short={match.teamAShort}
              name={match.teamAName}
              logoUrl={match.teamALogoUrl}
              size="lg"
            />
            <div>
              <div className="font-display font-bold text-lg text-[#172033]">
                {match.teamAName}
              </div>
              <div className="font-mono-num text-base font-bold text-[#2563EB]">
                {match.scoreSummaryA || '—'}
              </div>
            </div>
          </div>

          <div className="text-center space-y-1">
            <div className="font-display text-xs font-bold uppercase tracking-widest text-slate-400">
              {match.status === 'upcoming' ? 'Starts In' : 'Match Status'}
            </div>
            <div className="font-mono-num text-sm font-bold text-[#172033]">
              {match.status === 'upcoming'
                ? formatCountdown(match.startTime, nowMs)
                : match.rawStatusText || match.resultSummary || 'Data currently unavailable.'}
            </div>
            {match.oversText && (
              <div className="text-xs font-mono-num text-[#64748B]">{match.oversText}</div>
            )}
          </div>

          <div className="flex items-center md:justify-end gap-3.5">
            <div className="md:text-right order-2 md:order-1">
              <div className="font-display font-bold text-lg text-[#172033]">
                {match.teamBName}
              </div>
              <div className="font-mono-num text-base font-bold text-[#2563EB]">
                {match.scoreSummaryB || '—'}
              </div>
            </div>
            <div className="order-1 md:order-2">
              <TeamBadge
                short={match.teamBShort}
                name={match.teamBName}
                logoUrl={match.teamBLogoUrl}
                size="lg"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              {match.venue || 'Venue unavailable'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {new Date(match.startTime).toLocaleString()}
            </span>
          </div>

          <button
            type="button"
            disabled={!data.canCreateTeam}
            onClick={() => {
              if (!user) {
                onRequireAuth();
                return;
              }
              setBuildingTeam(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold px-5 py-2.5 text-sm transition cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create Team
          </button>
        </div>

        {data.teamBuilderBlockReason && (
          <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 flex items-start gap-2 text-xs text-amber-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{data.teamBuilderBlockReason}</span>
          </div>
        )}

        {match.scoringUnavailableReason && (
          <div className="mt-2.5 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex items-start gap-2 text-xs text-[#64748B]">
            <Activity className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{match.scoringUnavailableReason}</span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 overflow-x-auto">
        {(
          [
            { key: 'contests', label: `Contests (${data.contests.length})` },
            { key: 'teams', label: `My Teams (${data.myTeams.length})` },
            { key: 'leaderboard', label: 'Leaderboard' },
            { key: 'squad', label: `Squad & Points (${data.players.length})` },
          ] as Array<{ key: DetailTab; label: string }>
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`px-4 py-3 text-sm font-semibold border-b-2 transition whitespace-nowrap cursor-pointer ${
              tab === item.key
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* CONTESTS TAB */}
      {tab === 'contests' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter invite code"
                  className="rounded-xl bg-white border border-slate-200 pl-9 pr-3 py-2 text-sm text-[#172033] font-mono-num uppercase w-48 focus:border-[#2563EB]"
                />
              </div>
              <button
                type="submit"
                disabled={!inviteCodeInput.trim()}
                className="rounded-xl bg-white hover:bg-slate-50 border border-slate-200 px-3.5 py-2 text-sm font-semibold text-[#172033] disabled:opacity-50 cursor-pointer"
              >
                Join Code
              </button>
            </form>

            {match.fantasyEnabled && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    onRequireAuth();
                    return;
                  }
                  setShowCreatePrivate((v) => !v);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 px-4 py-2 text-sm font-semibold text-[#2563EB] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Private Contest
              </button>
            )}
          </div>

          {showCreatePrivate && (
            <form
              onSubmit={handleCreatePrivate}
              className="surface-card rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contest Title
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={privateTitle}
                  onChange={(e) => setPrivateTitle(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Entry Points (Virtual)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={privateEntry}
                  onChange={(e) => setPrivateEntry(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Max Spots</label>
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={privateSpots}
                  onChange={(e) => setPrivateSpots(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold py-2 px-4 text-sm cursor-pointer"
              >
                Create Contest
              </button>
            </form>
          )}

          {data.contests.length === 0 ? (
            <div className="surface-card rounded-2xl p-12 text-center space-y-2">
              <Trophy className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="font-display font-bold text-lg text-[#172033]">
                No Contests Open Yet
              </div>
              <p className="text-sm text-[#64748B] max-w-md mx-auto">
                No contests have been created for this match yet. Admins can open official leagues,
                or players can create private invite-only contests for fantasy-enabled matches.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.contests.map((c) => {
                const tiers = parsePrizeStructure(c.prizeStructureJson);
                const joined = data.myJoinedContestIds.includes(c.id);
                const pct = Math.min(100, Math.round((c.filledSpots / Math.max(1, c.maxSpots)) * 100));
                return (
                  <div key={c.id} className="surface-card rounded-2xl p-5 flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wide rounded px-2 py-0.5 bg-blue-50 text-[#2563EB] border border-blue-200">
                            {c.category}
                          </span>
                          {c.inviteCode && (
                            <span className="font-mono-num text-[10px] font-semibold text-slate-700 bg-slate-100 rounded px-2 py-0.5 border border-slate-200">
                              Code: {c.inviteCode}
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#172033] mt-1.5">
                          {c.title}
                        </h3>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#64748B]">Virtual Pool</div>
                        <div className="font-mono-num text-xl font-bold text-[#16A34A]">
                          {c.prizePool.toLocaleString()} pts
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs text-[#64748B] mb-1.5">
                        <span className="font-mono-num font-semibold text-[#172033]">
                          {c.filledSpots}/{c.maxSpots} spots filled
                        </span>
                        <span>{c.maxSpots - c.filledSpots} left</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-[#2563EB] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    {tiers.length > 0 && (
                      <div className="flex flex-wrap gap-2 text-[11px] text-[#64748B]">
                        {tiers.slice(0, 3).map((t) => (
                          <span
                            key={t.label}
                            className="rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 font-mono-num"
                          >
                            {t.label}: {t.points} pts
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 mt-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedContestId(c.id);
                          setTab('leaderboard');
                        }}
                        className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                      >
                        View Leaderboard
                      </button>

                      <button
                        type="button"
                        disabled={c.status !== 'open' || c.filledSpots >= c.maxSpots}
                        onClick={() => {
                          if (!user) {
                            onRequireAuth();
                            return;
                          }
                          if (data.myTeams.length === 0) {
                            if (data.canCreateTeam) {
                              setBuildingTeam(true);
                            } else {
                              showNotice('err', data.teamBuilderBlockReason || 'Team creation disabled.');
                            }
                            return;
                          }
                          setJoinTeamId(data.myTeams[0].id);
                          setJoiningContest(c);
                        }}
                        className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                          joined
                            ? 'bg-green-50 text-[#16A34A] border border-green-200'
                            : 'bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 text-white'
                        }`}
                      >
                        {c.status !== 'open'
                          ? 'Closed'
                          : c.entryPoints === 0
                          ? joined
                            ? 'Joined (Add XI)'
                            : 'Join Free'
                          : `Entry ${c.entryPoints} pts`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MY TEAMS TAB */}
      {tab === 'teams' && (
        <div className="space-y-4">
          {data.myTeams.length === 0 ? (
            <div className="surface-card rounded-2xl p-12 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="font-display font-bold text-lg text-[#172033]">
                No Saved Teams For This Match
              </div>
              <p className="text-sm text-[#64748B]">
                {data.canCreateTeam
                  ? 'Build your 11-player squad and assign Captain & Vice-Captain.'
                  : data.teamBuilderBlockReason}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.myTeams.map((t) => {
                const cap = data.players.find((p) => p.id === t.captainId);
                const vc = data.players.find((p) => p.id === t.viceCaptainId);
                return (
                  <div key={t.id} className="surface-card rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#172033]">{t.name}</h3>
                        <p className="text-xs text-[#64748B]">
                          {t.playerIds.length} players • {t.totalCredits} credits used
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num text-xl font-bold text-[#2563EB]">
                          {t.totalPoints}
                        </div>
                        <div className="text-[11px] text-[#64748B]">Points</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                      <div className="rounded-xl bg-blue-50/70 border border-blue-100 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-[#2563EB]">
                          Captain ({data.scoringRules.captainMultiplier}x)
                        </div>
                        <div className="text-sm font-semibold text-[#172033] truncate">
                          {cap?.name || 'Data unavailable'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-slate-600">
                          Vice-Captain ({data.scoringRules.viceCaptainMultiplier}x)
                        </div>
                        <div className="text-sm font-semibold text-[#172033] truncate">
                          {vc?.name || 'Data unavailable'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEADERBOARD TAB */}
      {tab === 'leaderboard' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[#172033]">Contest Leaderboard</h2>
            {data.contests.length > 0 && (
              <select
                value={selectedContestId ?? ''}
                onChange={(e) => setSelectedContestId(Number(e.target.value))}
                className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-1.5 text-sm text-[#172033]"
              >
                {data.contests.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.filledSpots} entries)
                  </option>
                ))}
              </select>
            )}
          </div>

          {data.contests.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No contests exist for this match yet.
            </div>
          ) : lbLoading ? (
            <div className="p-10 text-center text-sm text-[#64748B]">Loading rankings...</div>
          ) : leaderboard.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No participants have entered this contest yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-[#64748B] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 text-left">Rank</th>
                    <th className="py-3 px-4 text-left">Manager & Team</th>
                    <th className="py-3 px-4 text-right">C Pts</th>
                    <th className="py-3 px-4 text-right">VC Pts</th>
                    <th className="py-3 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaderboard.map((row) => (
                    <tr
                      key={row.entryId}
                      className={row.isCurrentUser ? 'bg-blue-50/70' : 'hover:bg-slate-50/60'}
                    >
                      <td className="py-3 px-4 font-mono-num font-bold text-[#172033]">
                        <div className="flex items-center gap-2">
                          <span>#{row.rank}</span>
                          {row.rankDelta > 0 ? (
                            <span className="inline-flex items-center text-[11px] text-[#16A34A]">
                              <TrendingUp className="w-3.5 h-3.5" />
                            </span>
                          ) : row.rankDelta < 0 ? (
                            <span className="inline-flex items-center text-[11px] text-red-500">
                              <TrendingDown className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <Minus className="w-3 h-3 text-slate-300" />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            username={row.user.username}
                            avatarUrl={row.user.avatarUrl}
                            size="sm"
                          />
                          <div>
                            <div className="font-semibold text-[#172033]">
                              {row.user.username}
                              {row.isCurrentUser && (
                                <span className="ml-1.5 text-[10px] font-bold text-[#2563EB]">
                                  (You)
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#64748B]">{row.teamName}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#64748B]">
                        {row.captainPoints}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#64748B]">
                        {row.viceCaptainPoints}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-[#2563EB]">
                        {row.points}
                        {row.rewardPoints > 0 && (
                          <div className="text-[10px] font-semibold text-[#16A34A]">
                            +{row.rewardPoints} prize
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SQUAD & POINTS BREAKDOWN TAB */}
      {tab === 'squad' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#172033]">
                Verified Squad & Fantasy Points
              </h2>
              <span className="text-xs text-[#64748B]">{data.players.length} players</span>
            </div>

            {data.players.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#64748B]">
                Data currently unavailable. Squad players will appear here once synced from Cricket
                Data API.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.players.map((p) => {
                  const open = expandedPlayerId === p.id;
                  return (
                    <div key={p.id}>
                      <button
                        type="button"
                        onClick={() => setExpandedPlayerId(open ? null : p.id)}
                        className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerAvatar imageUrl={p.imageUrl} name={p.name} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#172033] truncate">{p.name}</div>
                            <div className="text-xs text-[#64748B]">
                              {p.teamShort} • {p.role ?? 'Role N/A'} • Cr:{' '}
                              <span className="font-mono-num">
                                {p.credit !== null ? p.credit.toFixed(1) : 'N/A'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="font-mono-num text-sm font-bold text-[#2563EB]">
                              {p.fantasyPoints} pts
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {p.runs !== null ? `${p.runs}R` : '—'} •{' '}
                              {p.wickets !== null ? `${p.wickets}W` : '—'}
                            </div>
                          </div>
                          <ChevronRight
                            className={`w-4 h-4 text-slate-400 transition-transform ${
                              open ? 'rotate-90' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {open && (
                        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 text-xs">
                          {!p.breakdown ? (
                            <span className="text-[#64748B]">
                              No scorecard stats recorded for this player yet.
                            </span>
                          ) : (
                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 font-mono-num">
                              <div>
                                <div className="text-[#64748B]">Runs</div>
                                <div className="font-bold text-[#172033]">{p.breakdown.runs}</div>
                              </div>
                              <div>
                                <div className="text-[#64748B]">4s / 6s</div>
                                <div className="font-bold text-[#172033]">
                                  {p.breakdown.fours + p.breakdown.sixes}
                                </div>
                              </div>
                              <div>
                                <div className="text-[#64748B]">SR Bonus</div>
                                <div className="font-bold text-[#172033]">
                                  {p.breakdown.strikeRate}
                                </div>
                              </div>
                              <div>
                                <div className="text-[#64748B]">Wickets</div>
                                <div className="font-bold text-[#172033]">
                                  {p.breakdown.wickets}
                                </div>
                              </div>
                              <div>
                                <div className="text-[#64748B]">Econ/Mdn</div>
                                <div className="font-bold text-[#172033]">
                                  {p.breakdown.economy + p.breakdown.maidens}
                                </div>
                              </div>
                              <div>
                                <div className="text-[#64748B]">Fielding</div>
                                <div className="font-bold text-[#172033]">
                                  {p.breakdown.catches + p.breakdown.runOuts + p.breakdown.stumpings}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl overflow-hidden h-fit">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#2563EB]" />
              <h2 className="font-display text-lg font-bold text-[#172033]">Scoring Events</h2>
            </div>

            {data.events.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                No verified scoring events logged yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto thin-scroll">
                {data.events.map((ev) => (
                  <div key={ev.id} className="px-4 py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#172033]">{ev.description}</span>
                      <span className="font-mono-num font-bold text-[#16A34A]">
                        +{ev.pointsDelta}
                      </span>
                    </div>
                    <div className="text-[#64748B]">
                      Source: {ev.source} • {new Date(ev.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Join Contest Modal */}
      {joiningContest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-card animate-modal-rise w-full max-w-sm rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-[#172033]">
              Join {joiningContest.title}
            </h3>
            <p className="text-xs text-[#64748B]">
              Entry fee:{' '}
              <strong className="font-mono-num text-[#172033]">
                {joiningContest.entryPoints} virtual pts
              </strong>
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Choose Your Team
              </label>
              <select
                value={joinTeamId ?? ''}
                onChange={(e) => setJoinTeamId(Number(e.target.value))}
                className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-[#172033]"
              >
                {data.myTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.totalCredits} cr)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setJoiningContest(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleJoinContest}
                className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-5 py-2 text-sm font-semibold cursor-pointer"
              >
                Confirm Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
