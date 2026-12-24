import { useState } from 'react';
import {
  Wallet,
  Gift,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Award,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import type { MeDashboardPayload, UserProfile } from '../../fantasyTypes';

interface WalletViewProps {
  dashboard: MeDashboardPayload;
  onRefresh: () => Promise<void>;
  onUserUpdate: (u: UserProfile) => void;
}

export function WalletView({ dashboard, onRefresh, onUserUpdate }: WalletViewProps) {
  const [claiming, setClaiming] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const alreadyClaimed = dashboard.user.lastDailyClaim === today;

  const handleClaim = async () => {
    setFeedback(null);
    setClaiming(true);
    try {
      const res = await apiFetch<{ reward: number; user: UserProfile }>('/api/wallet/claim-daily', {
        method: 'POST',
      });
      onUserUpdate(res.user);
      setFeedback({ type: 'ok', text: `Claimed +${res.reward} daily virtual points!` });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to claim daily bonus.',
      });
    } finally {
      setClaiming(false);
    }
  };

  const formatTxType = (type: string) => {
    switch (type) {
      case 'signup_bonus':
        return 'Welcome Bonus';
      case 'daily_reward':
        return 'Daily Bonus';
      case 'contest_entry':
        return 'Contest Entry';
      case 'contest_reward':
        return 'Contest Reward';
      default:
        return type.replace(/_/g, ' ');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172033]">
            Virtual Points Wallet
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Free-to-play fantasy points ledger for contest entries and leaderboard rewards.
          </p>
        </div>
        <button
          onClick={handleClaim}
          disabled={alreadyClaimed || claiming}
          className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition cursor-pointer shrink-0 ${
            alreadyClaimed
              ? 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
              : 'bg-[#16A34A] hover:bg-green-700 text-white shadow-xs'
          }`}
        >
          {alreadyClaimed ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              Daily Bonus Claimed
            </>
          ) : (
            <>
              <Gift className="w-4 h-4" />
              {claiming ? 'Claiming...' : 'Claim +200 Daily Points'}
            </>
          )}
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm border ${
            feedback.type === 'ok'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold uppercase tracking-wide">
            Available Balance
            <Wallet className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="font-mono-num text-3xl font-bold text-[#172033] mt-2">
            {dashboard.user.pointsBalance.toLocaleString()}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Virtual points</div>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold uppercase tracking-wide">
            Total Earned
            <TrendingUp className="w-4 h-4 text-[#16A34A]" />
          </div>
          <div className="font-mono-num text-3xl font-bold text-[#16A34A] mt-2">
            +{dashboard.user.pointsEarned.toLocaleString()}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Bonuses & contest rewards</div>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold uppercase tracking-wide">
            Points Used
            <ArrowDownRight className="w-4 h-4 text-slate-500" />
          </div>
          <div className="font-mono-num text-3xl font-bold text-[#172033] mt-2">
            {dashboard.user.pointsUsed.toLocaleString()}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Entered in contests</div>
        </div>
      </div>

      <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900">
        <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
        <span>
          FANTASY XI is 100% free-to-play. Virtual points have no cash value and cannot be
          deposited, purchased, withdrawn, or wagered.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 surface-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#172033]">Points Ledger</h2>
            <span className="text-xs font-medium text-[#64748B]">
              {dashboard.transactions.length} entries
            </span>
          </div>

          {dashboard.transactions.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No virtual point transactions recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dashboard.transactions.map((tx) => {
                const isCredit = tx.amount >= 0;
                return (
                  <div
                    key={tx.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isCredit
                            ? 'bg-green-50 text-[#16A34A] border border-green-100'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowUpRight className="w-4 h-4" />
                        ) : (
                          <ArrowDownRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#172033] truncate">
                          {tx.description}
                        </div>
                        <div className="text-xs text-[#64748B] capitalize">
                          {formatTxType(tx.type)} • {new Date(tx.createdAt).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono-num text-sm font-bold ${
                          isCredit ? 'text-[#16A34A]' : 'text-[#172033]'
                        }`}
                      >
                        {isCredit ? '+' : ''}
                        {tx.amount.toLocaleString()} pts
                      </div>
                      <div className="font-mono-num text-[11px] text-[#64748B]">
                        Bal: {tx.balanceAfter.toLocaleString()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="surface-card rounded-2xl overflow-hidden h-fit">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#2563EB]" />
            <h2 className="font-display text-lg font-bold text-[#172033]">Achievements</h2>
          </div>

          {dashboard.badges.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              Build squads and win contests to unlock badges.
            </div>
          ) : (
            <div className="p-4 space-y-3">
              {dashboard.badges.map((badge) => (
                <div
                  key={badge.id}
                  className="rounded-xl bg-slate-50 border border-slate-200 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#172033]">{badge.label}</span>
                    <span className="text-[10px] font-mono-num font-semibold text-[#2563EB] bg-blue-50 border border-blue-100 rounded px-2 py-0.5">
                      {badge.badgeCode}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-1">{badge.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
