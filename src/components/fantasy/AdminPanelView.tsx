import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
  FileText,
  CheckCircle2,
  AlertCircle,
  Search,
  Database,
  Play,
  Save,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import type { ScoringRulesConfig } from '../../game/fantasyEngine';
import type {
  AdminLogRow,
  ApiSyncLogRow,
  ContestItem,
  MatchItem,
  ScoringEventItem,
  Tournament,
  UserProfile,
} from '../../fantasyTypes';

interface ApiHealthSnapshot {
  configured: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  hitsToday: number | null;
  hitsLimit: number | null;
  creditsRemaining: number | null;
  baseUrl?: string;
}

interface AdminOverviewPayload {
  stats: {
    totalUsers: number;
    totalMatches: number;
    totalPlayers: number;
    totalContests: number;
    totalEntries: number;
    totalTeams: number;
  };
  apiHealth: ApiHealthSnapshot;
  users: UserProfile[];
  tournaments: Tournament[];
  matches: MatchItem[];
  contests: ContestItem[];
  scoringRules: ScoringRulesConfig;
  apiSyncLogs: ApiSyncLogRow[];
  scoringLogs: ScoringEventItem[];
  adminLogs: AdminLogRow[];
}

interface SquadEditorRow {
  id: number;
  playerId: number;
  providerPlayerId: string;
  name: string;
  teamName: string;
  teamShort: string;
  role: string | null;
  credit: number | null;
  creditConfigured: boolean;
}

type AdminTab = 'api' | 'matches' | 'rules' | 'contests' | 'users' | 'logs';

export function AdminPanelView({ onMatchesUpdated }: { onMatchesUpdated: () => Promise<void> }) {
  const [tab, setTab] = useState<AdminTab>('api');
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [capResult, setCapResult] = useState<Record<string, unknown> | null>(null);

  // Players directory sync
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerOffset, setPlayerOffset] = useState(0);

  // Match squad editor
  const [editingMatchId, setEditingMatchId] = useState<number | null>(null);
  const [squadRows, setSquadRows] = useState<SquadEditorRow[]>([]);
  const [squadEdits, setSquadEdits] = useState<Record<number, { credit: string; role: string }>>({});

  // Scoring rules form
  const [rulesDraft, setRulesDraft] = useState<ScoringRulesConfig | null>(null);

  // Contest creation form
  const [contestMatchId, setContestMatchId] = useState<string>('');
  const [contestTitle, setContestTitle] = useState('Official Grand League');
  const [contestCat, setContestCat] = useState<'practice' | 'h2h' | 'small' | 'grand' | 'private'>(
    'grand'
  );
  const [contestEntry, setContestEntry] = useState(50);
  const [contestPrize, setContestPrize] = useState(2500);
  const [contestSpots, setContestSpots] = useState(50);

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiFetch<AdminOverviewPayload>('/api/admin/overview');
      setOverview(data);
      setRulesDraft(data.scoringRules);
      if (!contestMatchId && data.matches.length > 0) {
        setContestMatchId(String(data.matches[0].id));
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load admin overview.',
      });
    } finally {
      setLoading(false);
    }
  }, [contestMatchId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const runAction = async (key: string, fn: () => Promise<string>) => {
    setNotice(null);
    setBusyAction(key);
    try {
      const okMsg = await fn();
      setNotice({ type: 'ok', text: okMsg });
      await loadOverview();
      await onMatchesUpdated();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Operation failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const loadSquad = async (matchId: number) => {
    setEditingMatchId(matchId);
    setBusyAction(`load-squad-${matchId}`);
    try {
      const res = await apiFetch<{ squad: SquadEditorRow[] }>(
        `/api/admin/matches/${matchId}/squad`
      );
      setSquadRows(res.squad);
      const map: Record<number, { credit: string; role: string }> = {};
      for (const s of res.squad) {
        map[s.id] = {
          credit: s.credit !== null ? String(s.credit) : '',
          role: s.role ?? '',
        };
      }
      setSquadEdits(map);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load squad.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const saveSquadPlayer = async (row: SquadEditorRow) => {
    const edit = squadEdits[row.id];
    if (!edit) return;
    const body: { credit?: number; role?: string } = {};
    if (edit.credit.trim() !== '') {
      const num = Number(edit.credit);
      if (Number.isNaN(num) || num < 5 || num > 12) {
        setNotice({ type: 'err', text: 'Credit value must be between 5.0 and 12.0.' });
        return;
      }
      body.credit = num;
    }
    if (edit.role === 'WK' || edit.role === 'BAT' || edit.role === 'AR' || edit.role === 'BOWL') {
      body.role = edit.role;
    }
    await runAction(`save-sq-${row.id}`, async () => {
      await apiFetch(`/api/admin/squad/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      await loadSquad(editingMatchId!);
      return `Updated ${row.name}.`;
    });
  };

  const handleSaveRules = async (e: FormEvent) => {
    e.preventDefault();
    if (!rulesDraft) return;
    await runAction('save-rules', async () => {
      await apiFetch('/api/admin/scoring-rules', {
        method: 'PUT',
        body: JSON.stringify(rulesDraft),
      });
      return 'Scoring rules saved and match points recalculated.';
    });
  };

  const handleCreateContest = async (e: FormEvent) => {
    e.preventDefault();
    if (!contestMatchId) {
      setNotice({ type: 'err', text: 'Select a match first.' });
      return;
    }
    await runAction('create-contest', async () => {
      await apiFetch('/api/admin/contests', {
        method: 'POST',
        body: JSON.stringify({
          matchId: Number(contestMatchId),
          title: contestTitle,
          category: contestCat,
          entryPoints: Number(contestEntry),
          prizePool: Number(contestPrize),
          maxSpots: Number(contestSpots),
        }),
      });
      return 'Official contest created.';
    });
  };

  if (loading) {
    return (
      <div className="surface-card rounded-2xl p-12 text-center text-sm text-[#64748B]">
        Loading admin console...
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="surface-card rounded-2xl p-10 text-center text-sm text-red-600">
        {notice?.text || 'Admin access required.'}
      </div>
    );
  }

  const ruleFields: Array<{ key: keyof ScoringRulesConfig; label: string; step?: string }> = [
    { key: 'runPoint', label: 'Run Point', step: '0.5' },
    { key: 'fourBonus', label: 'Four Bonus', step: '0.5' },
    { key: 'sixBonus', label: 'Six Bonus', step: '0.5' },
    { key: 'wicketPoint', label: 'Wicket Point', step: '1' },
    { key: 'catchPoint', label: 'Catch Point', step: '1' },
    { key: 'runOutPoint', label: 'Run Out Point', step: '1' },
    { key: 'stumpingPoint', label: 'Stumping Point', step: '1' },
    { key: 'maidenOverPoint', label: 'Maiden Over Point', step: '1' },
    { key: 'srThreshold', label: 'SR Bonus Threshold', step: '1' },
    { key: 'srHighBonus', label: 'SR High Bonus', step: '1' },
    { key: 'econThreshold', label: 'Econ Bonus Threshold', step: '0.1' },
    { key: 'econLowBonus', label: 'Econ Low Bonus', step: '1' },
    { key: 'captainMultiplier', label: 'Captain Multiplier', step: '0.1' },
    { key: 'viceCaptainMultiplier', label: 'VC Multiplier', step: '0.1' },
    { key: 'maxCredits', label: 'Max Credits Budget', step: '1' },
    { key: 'maxPerTeam', label: 'Max Players / Team', step: '1' },
  ];

  const tabs: Array<{ key: AdminTab; label: string; icon: typeof Activity }> = [
    { key: 'api', label: 'API Monitoring', icon: Activity },
    { key: 'matches', label: 'Matches & Squads', icon: Database },
    { key: 'rules', label: 'Scoring Rules', icon: SlidersHorizontal },
    { key: 'contests', label: 'Contests', icon: Trophy },
    { key: 'users', label: 'Users & Roles', icon: Users },
    { key: 'logs', label: 'Audit Logs', icon: FileText },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] uppercase tracking-wider mb-1">
            <Shield className="w-3.5 h-3.5" />
            Admin Control Center
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172033]">
            Platform Operations & CricAPI
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 px-4 py-2 text-sm font-semibold text-[#172033] cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Users', val: overview.stats.totalUsers },
          { label: 'Matches', val: overview.stats.totalMatches },
          { label: 'Players', val: overview.stats.totalPlayers },
          { label: 'Contests', val: overview.stats.totalContests },
          { label: 'Teams', val: overview.stats.totalTeams },
          { label: 'Entries', val: overview.stats.totalEntries },
        ].map((k) => (
          <div key={k.label} className="surface-card rounded-xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              {k.label}
            </div>
            <div className="font-mono-num text-2xl font-bold text-[#172033] mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm border ${
            notice.type === 'ok'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition whitespace-nowrap cursor-pointer ${
                tab === t.key
                  ? 'border-[#2563EB] text-[#2563EB]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* API MONITORING */}
      {tab === 'api' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                CRICAPI_API_KEY Status
              </div>
              <div
                className={`font-display text-xl font-bold ${
                  overview.apiHealth.configured ? 'text-[#16A34A]' : 'text-amber-600'
                }`}
              >
                {overview.apiHealth.configured ? 'Configured' : 'Not Configured'}
              </div>
              <p className="text-xs text-[#64748B]">
                {overview.apiHealth.configured
                  ? 'Server-side API key is loaded securely.'
                  : 'Add CRICAPI_API_KEY in AI Studio Secrets to enable live CricAPI syncing.'}
              </p>
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Daily Quota Usage
              </div>
              <div className="font-mono-num text-xl font-bold text-[#172033]">
                {overview.apiHealth.hitsToday ?? '—'} / {overview.apiHealth.hitsLimit ?? '—'}
              </div>
              <p className="text-xs text-[#64748B]">
                Remaining credits:{' '}
                <span className="font-mono-num font-semibold">
                  {overview.apiHealth.creditsRemaining ?? '—'}
                </span>
              </p>
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Last Successful Sync
              </div>
              <div className="text-sm font-bold text-[#172033]">
                {overview.apiHealth.lastSuccessAt
                  ? new Date(overview.apiHealth.lastSuccessAt).toLocaleString()
                  : 'Never synced'}
              </div>
              {overview.apiHealth.lastError && (
                <p className="text-xs text-red-600 truncate" title={overview.apiHealth.lastError}>
                  Last error: {overview.apiHealth.lastError}
                </p>
              )}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#172033]">
              Manual Sync & Entitlement Actions
            </h2>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('probe', async () => {
                    const res = await apiFetch<Record<string, unknown>>(
                      '/api/admin/cricapi/capabilities'
                    );
                    setCapResult(res);
                    return 'Capability probe completed.';
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 px-4 py-2 text-sm font-semibold text-[#172033] disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-4 h-4 text-[#2563EB]" />
                {busyAction === 'probe' ? 'Probing...' : 'Run Capability Probe'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('sync-matches', async () => {
                    const res = await apiFetch<{ matchesSynced?: number }>(
                      '/api/admin/cricapi/sync-matches',
                      { method: 'POST' }
                    );
                    return `Synced ${res.matchesSynced ?? 0} matches from Cricket Data API.`;
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${busyAction === 'sync-matches' ? 'animate-spin' : ''}`} />
                Sync Matches Now
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sync Players Search (optional)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="e.g. Kohli"
                    className="rounded-xl bg-slate-50 border border-slate-200 pl-9 pr-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Offset</label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  value={playerOffset}
                  onChange={(e) => setPlayerOffset(Number(e.target.value))}
                  className="w-24 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('sync-players', async () => {
                    const res = await apiFetch<{ synced?: number }>(
                      '/api/admin/cricapi/sync-players',
                      {
                        method: 'POST',
                        body: JSON.stringify({ offset: playerOffset, search: playerSearch || undefined }),
                      }
                    );
                    return `Synced ${res.synced ?? 0} players into database.`;
                  })
                }
                className="rounded-xl bg-[#16A34A] hover:bg-green-700 text-white px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                Sync Players Directory
              </button>
            </div>

            {capResult && (
              <pre className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs font-mono-num text-[#172033] overflow-x-auto max-h-60">
                {JSON.stringify(capResult, null, 2)}
              </pre>
            )}
          </div>

          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-[#172033]">Recent API Sync Logs</h2>
            </div>
            {overview.apiSyncLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                No CricAPI requests logged yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-[#64748B] font-semibold uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 text-left">Endpoint</th>
                      <th className="py-2.5 px-4 text-left">Status</th>
                      <th className="py-2.5 px-4 text-right">Records</th>
                      <th className="py-2.5 px-4 text-right">Hits</th>
                      <th className="py-2.5 px-4 text-left">Error</th>
                      <th className="py-2.5 px-4 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.apiSyncLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 px-4 font-mono-num font-semibold text-[#172033]">
                          {log.endpoint}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              log.status === 'success'
                                ? 'bg-green-50 text-[#16A34A]'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {log.status} {log.httpStatus ? `(${log.httpStatus})` : ''}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num">
                          {log.recordsSynced}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num">
                          {log.hitsToday ?? '—'}/{log.hitsLimit ?? '—'}
                        </td>
                        <td className="py-2.5 px-4 text-red-600 max-w-xs truncate">
                          {log.errorMessage || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#64748B]">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MATCHES & SQUADS */}
      {tab === 'matches' && (
        <div className="space-y-6">
          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#172033]">Synced Matches</h2>
              <span className="text-xs text-[#64748B]">{overview.matches.length} matches</span>
            </div>
            {overview.matches.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#64748B]">
                No matches synced yet. Configure CRICAPI_API_KEY and click Sync Matches Now.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {overview.matches.map((m) => (
                  <div
                    key={m.id}
                    className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#172033]">{m.title}</div>
                      <div className="text-xs text-[#64748B] mt-0.5">
                        {m.status.toUpperCase()} • {m.matchType} • fantasyEnabled:{' '}
                        <strong>{String(m.fantasyEnabled)}</strong> • hasSquad:{' '}
                        <strong>{String(m.hasSquad)}</strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`sq-${m.id}`, async () => {
                            await apiFetch(`/api/admin/cricapi/sync-squad/${m.id}`, {
                              method: 'POST',
                            });
                            return `Synced squad for ${m.title}.`;
                          })
                        }
                        className="rounded-lg bg-white border border-slate-200 hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-[#172033] cursor-pointer"
                      >
                        Sync Squad
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadSquad(m.id)}
                        className="rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] cursor-pointer"
                      >
                        Edit Credits/Roles
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`sc-${m.id}`, async () => {
                            await apiFetch(`/api/admin/cricapi/sync-scorecard/${m.id}`, {
                              method: 'POST',
                            });
                            return `Synced scorecard for ${m.title}.`;
                          })
                        }
                        className="rounded-lg bg-white border border-slate-200 hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-[#172033] cursor-pointer"
                      >
                        Sync Scorecard
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`rc-${m.id}`, async () => {
                            await apiFetch(`/api/admin/matches/${m.id}/recalculate`, {
                              method: 'POST',
                            });
                            return `Recalculated points for ${m.title}.`;
                          })
                        }
                        className="rounded-lg bg-white border border-slate-200 hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-[#172033] cursor-pointer"
                      >
                        Recalc
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`pub-${m.id}`, async () => {
                            await apiFetch(`/api/admin/matches/${m.id}/publish`, {
                              method: 'POST',
                            });
                            return `Published results for ${m.title}.`;
                          })
                        }
                        className="rounded-lg bg-[#16A34A] hover:bg-green-700 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Publish Results
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {editingMatchId !== null && (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-[#172033]">
                  Squad Credit & Role Editor (Match #{editingMatchId})
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingMatchId(null)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  Close
                </button>
              </div>
              {squadRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#64748B]">
                  No squad players synced for this match yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[#64748B] font-semibold uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 text-left">Player</th>
                        <th className="py-2.5 px-4 text-left">Team</th>
                        <th className="py-2.5 px-4 text-left">Role</th>
                        <th className="py-2.5 px-4 text-left">Credit (5–12)</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {squadRows.map((row) => {
                        const edit = squadEdits[row.id] ?? { credit: '', role: '' };
                        return (
                          <tr key={row.id}>
                            <td className="py-2.5 px-4 font-semibold text-[#172033]">{row.name}</td>
                            <td className="py-2.5 px-4 text-[#64748B]">{row.teamShort}</td>
                            <td className="py-2.5 px-4">
                              <select
                                value={edit.role}
                                onChange={(e) =>
                                  setSquadEdits((prev) => ({
                                    ...prev,
                                    [row.id]: { ...edit, role: e.target.value },
                                  }))
                                }
                                className="rounded-lg bg-slate-50 border border-slate-200 px-2 py-1 text-xs"
                              >
                                <option value="">Unset</option>
                                <option value="WK">WK</option>
                                <option value="BAT">BAT</option>
                                <option value="AR">AR</option>
                                <option value="BOWL">BOWL</option>
                              </select>
                            </td>
                            <td className="py-2.5 px-4">
                              <input
                                type="number"
                                min={5}
                                max={12}
                                step={0.5}
                                value={edit.credit}
                                onChange={(e) =>
                                  setSquadEdits((prev) => ({
                                    ...prev,
                                    [row.id]: { ...edit, credit: e.target.value },
                                  }))
                                }
                                placeholder="e.g. 9.0"
                                className="w-24 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1 text-xs font-mono-num"
                              />
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => void saveSquadPlayer(row)}
                                className="rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white px-3 py-1 text-xs font-semibold cursor-pointer"
                              >
                                Save
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SCORING RULES */}
      {tab === 'rules' && rulesDraft && (
        <form onSubmit={handleSaveRules} className="surface-card rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#172033]">
              Configurable Fantasy Scoring Rules
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Saving recalculates every match&apos;s fantasy points and leaderboard rankings.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {ruleFields.map((f) => (
              <div key={f.key}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{f.label}</label>
                <input
                  type="number"
                  step={f.step || '1'}
                  value={Number(rulesDraft[f.key] ?? 0)}
                  onChange={(e) =>
                    setRulesDraft((prev) =>
                      prev ? { ...prev, [f.key]: Number(e.target.value) } : prev
                    )
                  }
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            ))}
          </div>
          <button
            type="submit"
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold px-6 py-2.5 text-sm cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save & Recalculate All
          </button>
        </form>
      )}

      {/* CONTESTS */}
      {tab === 'contests' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateContest} className="surface-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#172033]">
              Create Official Contest
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Match</label>
                <select
                  value={contestMatchId}
                  onChange={(e) => setContestMatchId(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="">Select match...</option>
                  {overview.matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={contestTitle}
                  onChange={(e) => setContestTitle(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={contestCat}
                  onChange={(e) => setContestCat(e.target.value as typeof contestCat)}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="grand">Grand League</option>
                  <option value="small">Small League</option>
                  <option value="h2h">Head-to-Head</option>
                  <option value="practice">Practice (Free)</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Entry Points
                </label>
                <input
                  type="number"
                  min={0}
                  value={contestEntry}
                  onChange={(e) => setContestEntry(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Virtual Prize Pool
                </label>
                <input
                  type="number"
                  min={0}
                  value={contestPrize}
                  onChange={(e) => setContestPrize(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Max Spots</label>
                <input
                  type="number"
                  min={2}
                  value={contestSpots}
                  onChange={(e) => setContestSpots(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={overview.matches.length === 0 || busyAction !== null}
              className="rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-semibold px-5 py-2.5 text-sm cursor-pointer"
            >
              Create Contest
            </button>
          </form>

          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="font-display text-lg font-bold text-[#172033]">All Contests</h3>
            </div>
            {overview.contests.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">No contests created yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {overview.contests.map((c) => (
                  <div key={c.id} className="px-5 py-3 flex items-center justify-between text-sm">
                    <div>
                      <div className="font-bold text-[#172033]">{c.title}</div>
                      <div className="text-xs text-[#64748B]">
                        Match #{c.matchId} • {c.category} • {c.filledSpots}/{c.maxSpots} spots
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-[#16A34A]">
                      {c.prizePool} pts
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* USERS & ROLES */}
      {tab === 'users' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-lg font-bold text-[#172033]">Registered Managers</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-[#64748B] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 text-left">User</th>
                  <th className="py-3 px-4 text-left">Player ID</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-left">Role</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#172033]">{u.username}</div>
                      <div className="text-xs text-[#64748B]">{u.email}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-[#64748B]">
                      {u.playerCode}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#172033]">
                      {u.pointsBalance.toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[11px] font-bold uppercase rounded px-2 py-0.5 border ${
                          u.role === 'admin'
                            ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`role-${u.id}`, async () => {
                            const nextRole = u.role === 'admin' ? 'user' : 'admin';
                            await apiFetch(`/api/admin/users/${u.id}/role`, {
                              method: 'PATCH',
                              body: JSON.stringify({ role: nextRole }),
                            });
                            return `Updated ${u.username} to ${nextRole}.`;
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1 text-xs font-semibold text-[#172033] cursor-pointer"
                      >
                        Make {u.role === 'admin' ? 'User' : 'Admin'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AUDIT LOGS */}
      {tab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-[#172033]">Admin Audit Trail</h2>
            </div>
            {overview.adminLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">No admin actions logged.</div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto thin-scroll">
                {overview.adminLogs.map((l) => (
                  <div key={l.id} className="px-4 py-3 text-xs space-y-0.5">
                    <div className="font-semibold text-[#172033]">
                      {l.action} • {l.targetType} {l.targetId ? `#${l.targetId}` : ''}
                    </div>
                    <div className="text-[#64748B]">
                      Admin #{l.adminUserId} • {new Date(l.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-[#172033]">Scoring Event Logs</h2>
            </div>
            {overview.scoringLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                No scoring events recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto thin-scroll">
                {overview.scoringLogs.map((ev) => (
                  <div key={ev.id} className="px-4 py-3 text-xs space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-[#172033]">{ev.description}</span>
                      <span className="font-mono-num font-bold text-[#16A34A]">
                        +{ev.pointsDelta}
                      </span>
                    </div>
                    <div className="text-[#64748B]">
                      Match #{ev.matchId} • {ev.source} • {new Date(ev.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
