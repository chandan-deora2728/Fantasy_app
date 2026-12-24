import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Play } from 'lucide-react';
import { BrainRushLogo } from './GameIcons';

interface WelcomeScreenProps {
  initialNickname: string;
  muted: boolean;
  onToggleMute: () => void;
  onEnter: (nickname: string) => void;
}

export function WelcomeScreen({
  initialNickname,
  muted,
  onToggleMute,
  onEnter,
}: WelcomeScreenProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    onEnter(nickname);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (!isInputFocused && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onEnter(nickname);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nickname, onEnter]);

  return (
    <div className="relative z-10 flex flex-col h-full w-full justify-between px-6 py-6 sm:px-10 sm:py-8">
      {/* Top corner mute utility */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={(e) => {
            onToggleMute();
            e.currentTarget.blur();
          }}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#0F152B]/80 border border-white/12 text-[#DCE4F9] hover:border-cyan-400/50 hover:text-white transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>

      {/* Centered focal lockup sitting over calm upper negative space */}
      <main className="flex flex-col items-center text-center my-auto pb-8 sm:pb-12">
        <div className="animate-float-slow">
          <BrainRushLogo />
        </div>

        <p className="mt-4 font-display text-lg sm:text-xl font-semibold tracking-wide text-[#CBD5F5]">
          Play Beyond Limits!
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 w-full max-w-sm flex flex-col items-center gap-4"
        >
          <div className="w-full text-left">
            <label
              htmlFor="player-nickname"
              className="block text-xs font-medium text-[#96A4CB] mb-1.5 ml-1"
            >
              Player Nickname
            </label>
            <input
              ref={inputRef}
              id="player-nickname"
              type="text"
              maxLength={18}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Enter your nickname"
              autoComplete="nickname"
              className="w-full h-12 px-4 rounded-xl bg-[#0E1428]/90 border border-white/15 text-[#F4F7FF] placeholder:text-[#66759E] text-base font-medium focus:border-cyan-400 transition-colors"
            />
          </div>

          <button
            type="submit"
            data-start="true"
            className="w-full h-14 px-8 rounded-xl bg-[#22D3EE] hover:bg-[#38E1FA] active:scale-[0.985] text-[#05101F] font-display text-lg font-extrabold tracking-wide inline-flex items-center justify-center gap-2.5 shadow-[0_0_32px_rgba(34,211,238,0.42)] hover:shadow-[0_0_42px_rgba(34,211,238,0.62)] transition-all cursor-pointer whitespace-nowrap"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>Play Now</span>
          </button>
        </form>
      </main>

      {/* Single flat control hint line */}
      <footer className="flex items-center justify-center text-center">
        <p className="text-xs sm:text-sm text-[#8E9BBF] tracking-wide">
          4 Arcade Mini-Games · Local High Scores · Enter to Start · M to Mute
        </p>
      </footer>
    </div>
  );
}
