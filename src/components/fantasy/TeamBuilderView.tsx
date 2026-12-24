import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Plus,
  AlertCircle,
  CheckCircle2,
  Shield,
  Users,
  ChevronRight,
} from 'lucide-react';
import {
  validateFantasyTeam,
  type PlayerRole,
  type ScoringRulesConfig,
} from '../../game/fantasyEngine';
import { apiFetch } from '../../lib/apiClient';
import { PlayerAvatar, TeamBadge } from './TeamAvatar';
import type { FantasyTeamItem, MatchItem, PlayerItem } from '../../fantasyTypes';

interface TeamBuilderViewProps {
  match: MatchItem;
  players: PlayerItem[];
  scoringRules: ScoringRulesConfig;
  existingTeamCount: number;
  onCancel: () => void;
  onSaved: (team: FantasyTeamItem) => void;
}

type RoleFilter = 'ALL' | PlayerRole;

export function TeamBuilderView({
  match,
  players,
  scoringRules,
  existingTeamCount,
  onCancel,
  onSaved,
}: TeamBuilderViewProps) {
  const [step, setStep] = useState<'select' | 'captains'>('select');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [captainId, setCaptainId] = useState<number | null>(null);
  const [viceCaptainId, setViceCaptainId] = useState<number | null>(null);
  const [teamName, setTeamName] = useState(`Team ${existingTeamCount + 1}`);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxCredits = match.maxCredits || scoringRules.maxCredits || 100;
  const maxPerTeam = match.maxPerTeam || scoringRules.maxPerTeam || 7;
  const teamSize = scoringRules.teamSize ?? 11;

  const validation = useMemo(
    () =>
      validateFantasyTeam(
        players.map((p) => ({
          id: p.id,
          teamShort: p.teamShort,
          role: p.role,
          credit: p.credit,
        })),
        selectedIds,
        captainId,
        viceCaptainId,
        maxCredits,
        maxPerTeam,
        scoringRules
      ),
    [players, selectedIds, captainId, viceCaptainId, maxCredits, maxPerTeam, scoringRules]
  );

  const selectedPlayers = useMemo(
    () => players.filter((p) => selectedIds.includes(p.id)),
    [players, selectedIds]
  );

  const filteredPlayers = useMemo(() => {
    return players.filter((p) => {
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;
      if (teamFilter !== 'ALL' && p.teamShort !== teamFilter) return false;
      return true;
    });
  }, [players, roleFilter, teamFilter]);

  const groupedSelected = useMemo(() => {
    const groups: Record<string, PlayerItem[]> = { WK: [], BAT: [], AR: [], BOWL: [], OTHER: [] };
    for (const p of selectedPlayers) {
      if (p.role === 'WK' || p.role === 'BAT' || p.role === 'AR' || p.role === 'BOWL') {
        groups[p.role].push(p);
      } else {
        groups.OTHER.push(p);
      }
    }
    return groups;
  }, [selectedPlayers]);

  const togglePlayer = (p: PlayerItem) => {
    setError(null);
    if (selectedIds.includes(p.id)) {
      setSelectedIds((prev) => prev.filter((id) => id !== p.id));
      if (captainId === p.id) setCaptainId(null);
      if (viceCaptainId === p.id) setViceCaptainId(null);
      return;
    }
    if (selectedIds.length >= teamSize) {
      setError(`You can only select ${teamSize} players.`);
      return;
    }
    if (p.credit === null || p.credit === undefined) {
      setError('Credits have not been configured for this player yet.');
      return;
    }
    const teamCount = selectedPlayers.filter((s) => s.teamShort === p.teamShort).length;
    if (teamCount >= maxPerTeam) {
      setError(`Max ${maxPerTeam} players allowed from ${p.teamShort}.`);
      return;
    }
    if (validation.creditsUsed + p.credit > maxCredits + 0.001) {
      setError(`Not enough credits left (${validation.creditsLeft} cr available).`);
      return;
    }
    setSelectedIds((prev) => [...prev, p.id]);
  };

  const canProceedToCaptains =
    selectedIds.length === teamSize &&
    validation.errors.filter((e) => !e.toLowerCase().includes('captain')).length === 0;

  const handleSave = async () => {
    setError(null);
    if (!validation.valid || !captainId || !viceCaptainId) {
      setError(validation.errors[0] || 'Please fix team selection errors.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ team: FantasyTeamItem }>('/api/teams', {
        method: 'POST',
        body: JSON.stringify({
          matchId: match.id,
          name: teamName.trim() || `Team ${existingTeamCount + 1}`,
          playerIds: selectedIds,
          captainId,
          viceCaptainId,
        }),
      });
      onSaved(res.team);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save fantasy team.');
    } finally {
      setSaving(false);
    }
  };

  const roleTabs: Array<{ key: RoleFilter; label: string; count?: number }> = [
    { key: 'ALL', label: 'All' },
    { key: 'WK', label: 'WK', count: validation.roleCounts.WK },
    { key: 'BAT', label: 'BAT', count: validation.roleCounts.BAT },
    { key: 'AR', label: 'AR', count: validation.roleCounts.AR },
    { key: 'BOWL', label: 'BOWL', count: validation.roleCounts.BOWL },
  ];

  const renderPitchRow = (label: string, list: PlayerItem[]) => {
    if (list.length === 0) return null;
    return (
      <div className="space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-widest text-green-900/75 text-center">
          {label}
        </div>
        <div className="flex flex-wrap justify-center gap-2.5">
          {list.map((p) => {
            const isC = captainId === p.id;
            const isVC = viceCaptainId === p.id;
            return (
              <div
                key={p.id}
                className="relative flex flex-col items-center w-[72px] text-center"
              >
                {isC && (
                  <span className="absolute -top-1 -right-0.5 z-10 w-5 h-5 rounded-full bg-[#2563EB] text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    C
                  </span>
                )}
                {isVC && (
                  <span className="absolute -top-1 -right-0.5 z-10 w-5 h-5 rounded-full bg-[#172033] text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                    VC
                  </span>
                )}
                <PlayerAvatar imageUrl={p.imageUrl} name={p.name} size="sm" />
                <div className="mt-1 px-1.5 py-0.5 rounded bg-white/95 border border-green-200 text-[10px] font-semibold text-[#172033] max-w-full truncate shadow-2xs">
                  {p.name.split(' ').slice(-1)[0]}
                </div>
                <div className="font-mono-num text-[9px] font-semibold text-green-950/80 mt-0.5">
                  {p.credit !== null ? `${p.credit} cr` : 'N/A'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <button
          onClick={step === 'captains' ? () => setStep('select') : onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#64748B] hover:text-[#172033] transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {step === 'captains' ? 'Back to Squad Selection' : 'Back to Match'}
        </button>

        <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
          <span
            className={`px-2.5 py-1 rounded-md ${
              step === 'select'
                ? 'bg-[#2563EB] text-white'
                : 'bg-green-50 text-[#16A34A] border border-green-200'
            }`}
          >
            1. Select {teamSize}
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span
            className={`px-2.5 py-1 rounded-md ${
              step === 'captains'
                ? 'bg-[#2563EB] text-white'
                : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}
          >
            2. Captain & VC
          </span>
        </div>
      </div>

      {/* Header Budget Bar */}
      <div className="surface-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <TeamBadge short={match.teamAShort} name={match.teamAName} logoUrl={match.teamALogoUrl} size="sm" />
            <div>
              <div className="font-display font-bold text-[#172033] text-sm sm:text-base">
                {match.teamAShort} vs {match.teamBShort}
              </div>
              <div className="text-xs text-[#64748B]">
                Max {maxPerTeam} players from one team • {maxCredits} credit budget
              </div>
            </div>
            <TeamBadge short={match.teamBShort} name={match.teamBName} logoUrl={match.teamBLogoUrl} size="sm" />
          </div>

          <div className="flex items-center gap-5 sm:gap-7">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Selected
              </div>
              <div className="font-mono-num text-xl font-bold text-[#172033]">
                {selectedIds.length}
                <span className="text-slate-400 text-sm">/{teamSize}</span>
              </div>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Credits Left
              </div>
              <div
                className={`font-mono-num text-xl font-bold ${
                  validation.creditsLeft < 0 ? 'text-red-600' : 'text-[#16A34A]'
                }`}
              >
                {validation.creditsLeft}
              </div>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block" />
            <div className="hidden sm:flex items-center gap-3 text-xs font-semibold">
              <span className="text-[#172033]">
                {match.teamAShort}:{' '}
                <span className="font-mono-num text-[#2563EB]">
                  {validation.teamCounts[match.teamAShort] ?? 0}
                </span>
              </span>
              <span className="text-[#172033]">
                {match.teamBShort}:{' '}
                <span className="font-mono-num text-[#2563EB]">
                  {validation.teamCounts[match.teamBShort] ?? 0}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 h-2 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-[#2563EB] transition-all duration-200 rounded-full"
            style={{ width: `${Math.min(100, (selectedIds.length / teamSize) * 100)}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          {step === 'select' ? (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {roleTabs.map((t) => (
                    <button
                      key={t.key}
                      onClick={() => setRoleFilter(t.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        roleFilter === t.key
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-slate-100 text-[#64748B] hover:bg-slate-200/70 hover:text-[#172033]'
                      }`}
                    >
                      {t.label}
                      {t.count !== undefined && (
                        <span className="ml-1 font-mono-num opacity-85">({t.count})</span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {['ALL', match.teamAShort, match.teamBShort].map((t) => (
                    <button
                      key={t}
                      onClick={() => setTeamFilter(t)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        teamFilter === t
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-[#64748B] border-slate-200 hover:text-[#172033]'
                      }`}
                    >
                      {t === 'ALL' ? 'Both Teams' : t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
                {filteredPlayers.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#64748B]">
                    No players match this filter.
                  </div>
                ) : (
                  filteredPlayers.map((p) => {
                    const isSelected = selectedIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        onClick={() => togglePlayer(p)}
                        className={`px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/75 hover:bg-blue-50'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerAvatar imageUrl={p.imageUrl} name={p.name} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#172033] truncate">
                                {p.name}
                              </span>
                              {p.isPlayingXi && (
                                <span className="text-[10px] font-semibold text-[#16A34A] bg-green-50 border border-green-200 rounded px-1.5 py-0.2">
                                  XI
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-[#64748B] mt-0.5">
                              <span className="font-semibold text-slate-700">{p.teamShort}</span>
                              <span>•</span>
                              <span>{p.role ?? 'Role N/A'}</span>
                              <span>•</span>
                              <span>
                                Sel:{' '}
                                <span className="font-mono-num">
                                  {p.selectedPct !== null ? `${p.selectedPct}%` : '—'}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-right">
                            <div className="font-mono-num text-sm font-bold text-[#172033]">
                              {p.credit !== null ? `${p.credit.toFixed(1)}` : '—'}
                            </div>
                            <div className="text-[10px] font-medium text-[#64748B]">Credits</div>
                          </div>

                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition ${
                              isSelected
                                ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                : 'bg-white border-slate-300 text-slate-500'
                            }`}
                          >
                            {isSelected ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Plus className="w-4 h-4" />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#64748B]">
                  {canProceedToCaptains ? (
                    <span className="inline-flex items-center gap-1.5 text-[#16A34A] font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      Squad valid! Choose your Captain and Vice-Captain next.
                    </span>
                  ) : (
                    validation.errors.find((e) => !e.toLowerCase().includes('captain')) ||
                    `Select ${teamSize} players to continue.`
                  )}
                </div>
                <button
                  type="button"
                  disabled={!canProceedToCaptains}
                  onClick={() => setStep('captains')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-semibold px-5 py-2.5 text-sm transition cursor-pointer shrink-0"
                >
                  Choose C & VC
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 space-y-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#172033]">
                    Assign Captain & Vice-Captain
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Captain earns{' '}
                    <strong className="text-[#172033]">{scoringRules.captainMultiplier}x</strong>{' '}
                    points and Vice-Captain earns{' '}
                    <strong className="text-[#172033]">
                      {scoringRules.viceCaptainMultiplier}x
                    </strong>{' '}
                    points.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Team Name
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="My Match XI"
                    className="w-full sm:max-w-xs rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2 text-sm text-[#172033] focus:bg-white focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {selectedPlayers.map((p) => {
                  const isC = captainId === p.id;
                  const isVC = viceCaptainId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlayerAvatar imageUrl={p.imageUrl} name={p.name} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#172033] truncate">{p.name}</div>
                          <div className="text-xs text-[#64748B]">
                            {p.teamShort} • {p.role ?? 'Role N/A'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCaptainId(p.id);
                            if (viceCaptainId === p.id) setViceCaptainId(null);
                          }}
                          className={`w-10 h-9 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            isC
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-[#2563EB]'
                          }`}
                        >
                          C
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setViceCaptainId(p.id);
                            if (captainId === p.id) setCaptainId(null);
                          }}
                          className={`w-10 h-9 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            isVC
                              ? 'bg-[#172033] text-white border-[#172033]'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-[#172033]'
                          }`}
                        >
                          VC
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="text-xs text-[#64748B]">
                  {validation.valid
                    ? 'Ready to save your squad!'
                    : validation.errors[0]}
                </div>
                <button
                  type="button"
                  disabled={!validation.valid || saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#16A34A] hover:bg-green-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-semibold px-6 py-2.5 text-sm transition cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Fantasy Team'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Pitch Preview */}
        <div className="lg:col-span-4 space-y-4">
          <div className="pitch-surface-light rounded-2xl p-5 space-y-4 min-h-[380px] flex flex-col">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-green-900 uppercase tracking-wide">
                <Users className="w-3.5 h-3.5" />
                Live XI Preview
              </div>
              <span className="font-mono-num text-xs font-bold text-green-900 bg-white/80 px-2 py-0.5 rounded-md border border-green-200">
                {selectedIds.length}/{teamSize}
              </span>
            </div>

            {selectedPlayers.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-green-900/70 px-4">
                <div className="font-display font-bold text-base">Your Pitch Is Empty</div>
                <p className="text-xs mt-1">
                  Tap players from the squad list to build your {teamSize}-player fantasy team.
                </p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-evenly gap-4 py-2">
                {renderPitchRow('Wicketkeepers', groupedSelected.WK)}
                {renderPitchRow('Batters', groupedSelected.BAT)}
                {renderPitchRow('All-Rounders', groupedSelected.AR)}
                {renderPitchRow('Bowlers', groupedSelected.BOWL)}
                {renderPitchRow('Role Unspecified', groupedSelected.OTHER)}
              </div>
            )}
          </div>

          <div className="surface-card rounded-2xl p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Role Limits
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              {(['WK', 'BAT', 'AR', 'BOWL'] as PlayerRole[]).map((role) => {
                const count = validation.roleCounts[role];
                const min =
                  role === 'WK'
                    ? scoringRules.minWk ?? 1
                    : role === 'BAT'
                    ? scoringRules.minBat ?? 3
                    : role === 'AR'
                    ? scoringRules.minAr ?? 1
                    : scoringRules.minBowl ?? 3;
                const max =
                  role === 'WK'
                    ? scoringRules.maxWk ?? 4
                    : role === 'BAT'
                    ? scoringRules.maxBat ?? 6
                    : role === 'AR'
                    ? scoringRules.maxAr ?? 4
                    : scoringRules.maxBowl ?? 6;
                return (
                  <div
                    key={role}
                    className="rounded-lg bg-slate-50 border border-slate-200 py-2 px-1"
                  >
                    <div className="text-[10px] font-bold text-[#64748B]">{role}</div>
                    <div className="font-mono-num text-sm font-bold text-[#172033]">{count}</div>
                    <div className="text-[9px] text-slate-400">
                      {min}–{max}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
