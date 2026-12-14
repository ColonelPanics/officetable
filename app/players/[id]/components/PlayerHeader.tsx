import { AchievementProgressRing } from './AchievementProgressRing';
import { setPlayerAvatarUrl, removePlayerAvatar } from '@/lib/avatarClient';

interface PlayerHeaderProps {
  player: {
    id: number;
    name: string;
    status: string;
    created_at: string;
    first_played_at: string | null;
    avatar_url?: string | null;
  };
  /** Rank in the viewed game (1 = top of the leaderboard), null = unranked. */
  rank: number | null;
  /** Current rating in the viewed game, null = never played. */
  rating: number | null;
  contextLabel: string;
  achievementUnlocked: number;
  achievementTotal: number;
  onStatusChange: (newStatus: string) => void;
  onAvatarChange?: (avatarUrl: string | null) => void;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Redesign profile hero: identity block + rank/rating panel. */
export function PlayerHeader({
  player, rank, rating, contextLabel, achievementUnlocked, achievementTotal, onStatusChange, onAvatarChange,
}: PlayerHeaderProps) {
  async function promptForAvatar() {
    const input = window.prompt(
      'Avatar image URL (use a publicly-reachable link so it embeds in Google Chat):',
      player.avatar_url ?? ''
    );
    if (input === null) return; // cancelled

    const url = input.trim();
    try {
      if (url === '') {
        if (player.avatar_url && !window.confirm("Remove this player's avatar?")) return;
        await removePlayerAvatar(player.id);
        onAvatarChange?.(null);
      } else {
        await setPlayerAvatarUrl(player.id, url);
        onAvatarChange?.(url);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update avatar');
    }
  }

  const initials = player.name
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');

  return (
    <section className="profile-hero mb-8">
      <div className="profile-identity">
        <div className="group relative w-[105px] h-[105px] flex-none">
          <div className="profile-avatar">
            {player.avatar_url ? <img src={player.avatar_url} alt={player.name} /> : initials}
            {rank !== null && <i>{rank}</i>}
          </div>
          <button
            onClick={promptForAvatar}
            className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-full text-white text-xl cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
            title={player.avatar_url ? 'Change avatar URL' : 'Set avatar URL'}
          >
            📷
          </button>
        </div>
        <div>
          <div className="eyebrow flex items-center gap-2">
            <span>{contextLabel}</span>
            <span>·</span>
            <span className={player.status === 'retired' ? 'text-[color:var(--dim)]' : 'text-[#54d6a3]'}>
              {player.status.toUpperCase()}
            </span>
            <button
              onClick={async () => {
                const newStatus = player.status === 'retired' ? 'active' : 'retired';
                try {
                  const res = await fetch('/api/players', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: player.id, status: newStatus }),
                  });
                  if (!res.ok) throw new Error('Failed to update');
                  onStatusChange(newStatus);
                } catch {
                  alert('Failed to update player status');
                }
              }}
              className="text-[7px] text-gray-400 hover:text-gray-200 border border-gray-600 hover:border-gray-400 px-1.5 py-0.5 font-bold tracking-widest transition-colors"
            >
              {player.status === 'retired' ? 'REACTIVATE' : 'RETIRE'}
            </button>
          </div>
          <h1>{player.name}</h1>
          <p>
            {player.first_played_at
              ? `Playing since ${formatDate(player.first_played_at)}`
              : 'Yet to play a match'}
          </p>
        </div>
      </div>

      <div className="profile-rank">
        <span className="eyebrow">SEASON RANK</span>
        <strong>
          <small>#</small>
          {rank !== null ? String(rank).padStart(2, '0') : '—'}
        </strong>
        <div>
          <b>{rating !== null ? rating.toFixed(3) : '—'}</b>
          <span>RATING</span>
        </div>
        <div className="col-span-2 pt-2">
          <AchievementProgressRing
            unlocked={achievementUnlocked}
            total={achievementTotal}
            size={72}
          />
        </div>
      </div>
    </section>
  );
}
