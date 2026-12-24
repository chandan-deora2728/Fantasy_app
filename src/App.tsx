import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import {
  Calendar,
  MapPin,
  RefreshCw,
  Search,
  Trophy,
  Users,
  Wallet,
  User,
  Shield,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Clock,
  ChevronRight,
  Database,
  ShieldCheck,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase } from './lib/firebase';
import { apiFetch, getMemoryToken, setSessionToken } from './lib/apiClient';
import { formatCountdown } from './game/fantasyEngine';
import { BrandLogo, PlayerAvatar, TeamBadge, UserAvatar } from './components/fantasy/TeamAvatar';
import { AuthModal } from './components/fantasy/AuthModal';
import { MatchDetailView } from './components/fantasy/MatchDetailView';
import { WalletView } from './components/fantasy/WalletView';
import { ProfileView } from './components/fantasy/ProfileView';
import { AdminPanelView } from './components/fantasy/AdminPanelView';
import type {
  GlobalRankRow,
  MatchItem,
  MeDashboardPayload,
  Tournament,
  UserProfile,
} from './fantasyTypes';

type ViewKey = 'matches' | 'players' | 'leaderboard' | 'wallet' | 'profile' | 'admin';
type MatchStatusFilter = 'all' | 'live' | 'upcoming' | 'completed';

interface ProviderStatus {
  configured: boolean;
  name: string;
  lastSuccessAt: string | null;
  lastError: string | null;
}

interface DirectoryPlayer {
  id: number;
  providerPlayerId: string;
  name: string;
  country: string | null;
  role: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  imageUrl: string | null;
}

export default function App() {
  const [view, setView] = useState<ViewKey>('matches');
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboard, setDashboard] = useState<MeDashboardPayload | null>(null);

  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<MatchStatusFilter>('all');
  const [tournamentFilter, setTournamentFilter] = useState<string>('all');
  const [nowMs, setNowMs] = useState(Date.now());

  const [globalBoard, setGlobalBoard] = useState<GlobalRankRow[]>([]);
  const [globalLoading, setGlobalLoading] = useState(false);

  const [playerRows, setPlayerRows] = useState<DirectoryPlayer[]>([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [playersLoading, setPlayersLoading] = useState(false);

  const loadMatches = useCallback(async () => {
    try {
      const res = await apiFetch<{
        matches: MatchItem[];
        tournaments: Tournament[];
        provider: ProviderStatus;
      }>('/api/matches');
      setMatches(res.matches);
      setTournaments(res.tournaments);
      setProvider(res.provider);
      setMatchesError(null);
    } catch {
      setMatchesError('Unable to connect to Cricket Data API. Please try again.');
    } finally {
      setMatchesLoading(false);
    }
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const data = await apiFetch<MeDashboardPayload>('/api/me');
      setUser(data.user);
      setDashboard(data);
    } catch {
      setUser(null);
      setDashboard(null);
    }
  }, []);

  const loadGlobalLeaderboard = useCallback(async () => {
    setGlobalLoading(true);
    try {
      const res = await apiFetch<{ leaderboard: GlobalRankRow[] }>('/api/leaderboard/global');
      setGlobalBoard(res.leaderboard);
    } catch {
      setGlobalBoard([]);
    } finally {
      setGlobalLoading(false);
    }
  }, []);

  const loadPlayers = useCallback(async (search: string) => {
    setPlayersLoading(true);
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiFetch<{ players: DirectoryPlayer[] }>(`/api/players${q}`);
      setPlayerRows(res.players);
    } catch {
      setPlayerRows([]);
    } finally {
      setPlayersLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser || getMemoryToken()) {
        void loadMe();
      }
    });
    return () => unsub();
  }, [loadMatches, loadMe]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] });
    socket.on('dashboard:updated', () => {
      void loadMatches();
    });
    return () => {
      socket.disconnect();
    };
  }, [loadMatches]);

  useEffect(() => {
    if (view === 'leaderboard') void loadGlobalLeaderboard();
    if (view === 'players') void loadPlayers(playerSearch);
  }, [view, loadGlobalLeaderboard, loadPlayers, playerSearch]);

  const handleRetrySync = async () => {
    setSyncing(true);
    setSyncFeedback(null);
    try {
      await apiFetch('/api/matches/sync', { method: 'POST' });
      await loadMatches();
      setSyncFeedback('Match feed refreshed from Cricket Data API.');
    } catch {
      setMatchesError('Unable to connect to Cricket Data API. Please try again.');
    } finally {
      setSyncing(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    setSessionToken(null);
    try {
      await logOutFirebase();
    } catch {
      // Not signed into Firebase
    }
    setUser(null);
    setDashboard(null);
    if (view === 'wallet' || view === 'profile' || view === 'admin') {
      setView('matches');
    }
  };

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (tournamentFilter !== 'all' && String(m.tournamentId ?? '') !== tournamentFilter) {
        return false;
      }
      return true;
    });
  }, [matches, statusFilter, tournamentFilter]);

  const counts = useMemo(() => {
    return {
      all: matches.length,
      live: matches.filter((m) => m.status === 'live').length,
      upcoming: matches.filter((m) => m.status === 'upcoming').length,
      completed: matches.filter((m) => m.status === 'completed').length,
    };
  }, [matches]);

  const handleNavigate = (target: ViewKey) => {
    if ((target === 'wallet' || target === 'profile' || target === 'admin') && !user) {
      setAuthModalOpen(true);
      return;
    }
    if (target === 'admin' && user?.role !== 'admin') return;
    setSelectedMatchId(null);
    setView(target);
  };

  const navItems: Array<{ key: ViewKey; label: string; icon: typeof Trophy; show: boolean }> = [
    { key: 'matches', label: 'Matches', icon: Calendar, show: true },
    { key: 'players', label: 'Players', icon: Database, show: true },
    { key: 'leaderboard', label: 'Leaderboard', icon: Trophy, show: true },
    { key: 'wallet', label: 'Wallet', icon: Wallet, show: Boolean(user) },
    { key: 'profile', label: 'Profile', icon: User, show: Boolean(user) },
    { key: 'admin', label: 'Admin', icon: Shield, show: user?.role === 'admin' },
  ];

  const apiUnavailable = provider?.configured === false || Boolean(matchesError);

  const handlePlayerSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadPlayers(playerSearch);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FB] text-[#172033]">
      {/* Sticky Light Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleNavigate('matches')}
            className="cursor-pointer shrink-0"
          >
            <BrandLogo />
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
            {navItems
              .filter((i) => i.show)
              .map((item) => {
                const Icon = item.icon;
                const active = view === item.key && selectedMatchId === null;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleNavigate(item.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-blue-50 text-[#2563EB]'
                        : 'text-[#64748B] hover:text-[#172033] hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
          </nav>

          {/* Right Auth / Balance Area */}
          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => handleNavigate('wallet')}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-green-50 border border-green-200 px-3 py-1.5 text-xs font-bold text-[#16A34A] font-mono-num whitespace-nowrap cursor-pointer hover:bg-green-100 transition"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  {user.pointsBalance.toLocaleString()} pts
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('profile')}
                  className="inline-flex items-center gap-2 rounded-lg hover:bg-slate-100 px-1.5 py-1 transition cursor-pointer"
                >
                  <UserAvatar username={user.username} avatarUrl={user.avatarUrl} size="sm" />
                  <span className="hidden lg:inline text-sm font-semibold text-[#172033] max-w-[120px] truncate">
                    {user.username}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-red-600 transition cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 whitespace-nowrap transition cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile Compact Nav */}
        <div className="md:hidden border-t border-slate-100 bg-white px-2 py-1.5 flex items-center justify-around gap-1">
          {navItems
            .filter((i) => i.show)
            .map((item) => {
              const Icon = item.icon;
              const active = view === item.key && selectedMatchId === null;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavigate(item.key)}
                  className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-semibold transition cursor-pointer min-w-0 ${
                    active ? 'text-[#2563EB] bg-blue-50' : 'text-[#64748B]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {selectedMatchId !== null ? (
          <MatchDetailView
            matchId={selectedMatchId}
            user={user}
            onBack={() => setSelectedMatchId(null)}
            onRequireAuth={() => setAuthModalOpen(true)}
            onUserChanged={loadMe}
          />
        ) : view === 'matches' ? (
          <div className="space-y-6">
            {/* Clean Light Dashboard Header */}
            <section className="surface-card rounded-2xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-3xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2563EB]">
                  <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                  Verified Free-to-Play Fantasy Cricket
                </div>
                <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-[#172033] tracking-tight text-balance">
                  Build Your Team. Predict The Game. Rule The League.
                </h1>
                <p className="text-sm text-[#64748B] leading-relaxed">
                  Real fixtures, squads, and scoring powered strictly by Cricket Data API. No
                  simulated matches, no fabricated scores, and virtual points only.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRetrySync()}
                  disabled={syncing}
                  className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 px-4 py-2.5 text-sm font-semibold text-[#172033] disabled:opacity-60 transition cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : 'Refresh Feed'}
                </button>
                {!user && (
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer"
                  >
                    Create Free Account
                  </button>
                )}
              </div>
            </section>

            {/* Honest API Connection Status Banner */}
            {apiUnavailable && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-display font-bold text-sm text-amber-950">
                      Unable to connect to Cricket Data API. Please try again.
                    </div>
                    <p className="text-xs text-amber-900/90 leading-relaxed">
                      {provider?.configured === false
                        ? 'CRICAPI_API_KEY is not configured in server secrets yet. Once added, verified live, upcoming, and completed matches will sync automatically—no sample fixtures are shown.'
                        : matchesError || provider?.lastError || 'Check your CricAPI subscription or network connection.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRetrySync()}
                  disabled={syncing}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Retry Sync
                </button>
              </div>
            )}

            {syncFeedback && !apiUnavailable && (
              <div className="rounded-xl bg-green-50 border border-green-200 px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-green-800">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                {syncFeedback}
              </div>
            )}

            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                {(
                  [
                    { key: 'all', label: `All (${counts.all})` },
                    { key: 'live', label: `Live (${counts.live})` },
                    { key: 'upcoming', label: `Upcoming (${counts.upcoming})` },
                    { key: 'completed', label: `Completed (${counts.completed})` },
                  ] as Array<{ key: MatchStatusFilter; label: string }>
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setStatusFilter(t.key)}
                    className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer shrink-0 ${
                      statusFilter === t.key
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#172033]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                {tournaments.length > 0 && (
                  <select
                    value={tournamentFilter}
                    onChange={(e) => setTournamentFilter(e.target.value)}
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-[#172033]"
                  >
                    <option value="all">All Tournaments</option>
                    {tournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
                {provider?.lastSuccessAt && (
                  <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-[#64748B]">
                    <Clock className="w-3.5 h-3.5" />
                    Updated {new Date(provider.lastSuccessAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
            </div>

            {/* Matches Grid */}
            {matchesLoading ? (
              <div className="surface-card rounded-2xl p-12 text-center text-sm text-[#64748B]">
                Loading matches from database...
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className="surface-card rounded-2xl p-10 sm:p-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto">
                  <Calendar className="w-6 h-6 text-slate-400" />
                </div>
                <h2 className="font-display text-xl font-bold text-[#172033]">
                  Data currently unavailable.
                </h2>
                <p className="text-sm text-[#64748B] max-w-md mx-auto">
                  No verified {statusFilter === 'all' ? '' : statusFilter} matches are currently
                  synced from Cricket Data API. Once your API key is configured and synced, live
                  fixtures will appear right here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMatchId(m.id)}
                    className="surface-card rounded-2xl p-5 text-left hover:border-[#2563EB]/60 transition flex flex-col gap-4 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#64748B] truncate">
                        {m.tournament?.name || m.matchType}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide rounded-md px-2 py-0.5 border shrink-0 ${
                          m.status === 'live'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : m.status === 'completed'
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-blue-50 text-[#2563EB] border-blue-200'
                        }`}
                      >
                        {m.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamBadge
                          short={m.teamAShort}
                          name={m.teamAName}
                          logoUrl={m.teamALogoUrl}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-[#172033] truncate">
                            {m.teamAShort}
                          </div>
                          <div className="font-mono-num text-xs font-semibold text-[#2563EB]">
                            {m.scoreSummaryA || '—'}
                          </div>
                        </div>
                      </div>

                      <div className="text-center shrink-0 px-1">
                        <div className="text-[10px] font-bold text-slate-400">VS</div>
                        <div className="font-mono-num text-[11px] font-semibold text-[#172033] mt-0.5">
                          {m.status === 'upcoming' ? formatCountdown(m.startTime, nowMs) : m.matchType}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 min-w-0 justify-end">
                        <div className="min-w-0 text-right">
                          <div className="font-display font-bold text-sm text-[#172033] truncate">
                            {m.teamBShort}
                          </div>
                          <div className="font-mono-num text-xs font-semibold text-[#2563EB]">
                            {m.scoreSummaryB || '—'}
                          </div>
                        </div>
                        <TeamBadge
                          short={m.teamBShort}
                          name={m.teamBName}
                          logoUrl={m.teamBLogoUrl}
                          size="md"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-[#64748B]">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{m.venue || 'Venue TBD'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#2563EB] shrink-0 group-hover:translate-x-0.5 transition">
                        {m.fantasyEnabled ? 'Enter' : 'View'}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : view === 'players' ? (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172033]">
                  Verified Players Directory
                </h1>
                <p className="text-sm text-[#64748B] mt-1">
                  Search real players synced from Cricket Data API.
                </p>
              </div>
              <form onSubmit={handlePlayerSearchSubmit} className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="Search player name..."
                    className="rounded-xl bg-white border border-slate-200 pl-9 pr-3 py-2 text-sm text-[#172033] w-56 focus:border-[#2563EB]"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  Search
                </button>
              </form>
            </div>

            {playersLoading ? (
              <div className="surface-card rounded-2xl p-12 text-center text-sm text-[#64748B]">
                Searching players...
              </div>
            ) : playerRows.length === 0 ? (
              <div className="surface-card rounded-2xl p-12 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="font-display font-bold text-lg text-[#172033]">
                  Data currently unavailable.
                </div>
                <p className="text-sm text-[#64748B]">
                  No synced players match your query yet. Admins can sync the players directory once
                  CRICAPI_API_KEY is configured.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {playerRows.map((p) => (
                  <div key={p.id} className="surface-card rounded-2xl p-4 flex items-center gap-3.5">
                    <PlayerAvatar imageUrl={p.imageUrl} name={p.name} size="lg" />
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-[#172033] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5">
                        {p.country || 'Country unavailable'}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {p.role ?? 'Role unavailable'}
                        {p.battingStyle ? ` • ${p.battingStyle}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : view === 'leaderboard' ? (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172033]">
                Global Manager Rankings
              </h1>
              <p className="text-sm text-[#64748B] mt-1">
                Real registered managers ranked by total virtual points earned. Zero bots.
              </p>
            </div>

            <div className="surface-card rounded-2xl overflow-hidden">
              {globalLoading ? (
                <div className="p-12 text-center text-sm text-[#64748B]">
                  Loading global leaderboard...
                </div>
              ) : globalBoard.length === 0 ? (
                <div className="p-12 text-center text-sm text-[#64748B]">
                  No registered managers found yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-[#64748B] border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-5 text-left">Rank</th>
                        <th className="py-3 px-5 text-left">Manager</th>
                        <th className="py-3 px-5 text-left">Player ID</th>
                        <th className="py-3 px-5 text-right">Points Earned</th>
                        <th className="py-3 px-5 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {globalBoard.map((row) => {
                        const isMe = user?.id === row.id;
                        return (
                          <tr
                            key={row.id}
                            className={isMe ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'}
                          >
                            <td className="py-3.5 px-5 font-mono-num font-bold text-[#172033]">
                              #{row.rank}
                            </td>
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <UserAvatar
                                  username={row.username}
                                  avatarUrl={row.avatarUrl}
                                  size="sm"
                                />
                                <span className="font-semibold text-[#172033]">
                                  {row.username}
                                  {isMe && (
                                    <span className="ml-1.5 text-[10px] font-bold text-[#2563EB]">
                                      (You)
                                    </span>
                                  )}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-5 font-mono-num text-xs text-[#64748B]">
                              {row.playerCode}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono-num font-bold text-[#16A34A]">
                              {row.pointsEarned.toLocaleString()}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono-num font-semibold text-[#172033]">
                              {row.pointsBalance.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : view === 'wallet' && dashboard ? (
          <WalletView dashboard={dashboard} onRefresh={loadMe} onUserUpdate={setUser} />
        ) : view === 'profile' && dashboard ? (
          <ProfileView
            dashboard={dashboard}
            onRefresh={loadMe}
            onUserUpdate={setUser}
            onOpenMatch={(id) => setSelectedMatchId(id)}
          />
        ) : view === 'admin' && user?.role === 'admin' ? (
          <AdminPanelView onMatchesUpdated={loadMatches} />
        ) : null}
      </main>

      {/* Clean Light Footer */}
      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748B]">
          <div>
            <strong className="text-[#172033]">FANTASY XI</strong> — Free-to-play fantasy cricket
            powered by Cricket Data API (CricAPI v1). Virtual rewards only; no real-money wagering.
          </div>
          <div className="shrink-0">
            Data policy: Zero fabricated fixtures or bot users.
          </div>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(authedUser) => {
          setUser(authedUser);
          void loadMe();
        }}
      />
    </div>
  );
}
