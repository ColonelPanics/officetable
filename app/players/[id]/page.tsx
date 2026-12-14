"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { PlayerHeader } from "./components/PlayerHeader";
import { CareerHighlights } from "./components/CareerHighlights";
import { GameSection } from "./components/GameSection";
import { GamblingSection } from "./components/GamblingSection";
import { useSelectedGame } from "@/lib/hooks/useSelectedGame";

interface EloHistoryPoint {
  elo: number;
  date: string;
}

interface SkillGainRecord {
  gain: number;
  date: string;
  score: number;
  opponent_score: number;
  opponents: string[];
  teammates: string[];
}

interface SkillLossRecord {
  loss: number;
  date: string;
  score: number;
  opponent_score: number;
  opponents: string[];
  teammates: string[];
}

interface GameRecords {
  highest_elo: number;
  highest_elo_date: string | null;
  lowest_elo: number;
  lowest_elo_date: string | null;
  longest_win_streak: number;
  longest_win_streak_start: string | null;
  longest_win_streak_end: string | null;
  longest_lose_streak: number;
  longest_lose_streak_start: string | null;
  longest_lose_streak_end: string | null;
  longest_unbeaten_streak: number;
  longest_unbeaten_streak_start: string | null;
  longest_unbeaten_streak_end: string | null;
  biggest_gain: SkillGainRecord | null;
  biggest_loss: SkillLossRecord | null;
}

interface Achievement {
  achievement_id: number;
  achievement_name: string;
  achievement_description: string;
  achievement_category: string;
  achievement_icon: string | null;
  count: number;
  first_earned_at: string;
  /** Comma-joined distinct season ids this entry was earned in (all-time rollup). */
  earned_season_ids: string | null;
  /** Earn count inside the currently scoped season. */
  season_count: number;
}

interface AllAchievement {
  id: number;
  name: string;
  description: string;
  category: string;
  icon: string | null;
  /** Earn-ledger: 'alltime' = career totals; 'season' = resets each season. */
  scope?: string;
}

interface GameStat {
  game_id: number;
  game_name: string;
  score_type: string;
  score_value: number;
  image_url?: string | null;
  elo: number;
  total_matches: number;
  wins: number;
  losses: number;
  draws: number;
  points_scored: number;
  points_conceded: number;
  records: GameRecords;
  elo_history: EloHistoryPoint[];
  /** Current streak in the house 'W5'/'L2'/'D1' form ('' = no matches yet). */
  current_streak: string;
  achievements: Achievement[];
}

interface Opponent {
  player_name: string;
  score: number;
  team: number;
}

interface RecentMatch {
  id: number;
  game_id: number;
  played_at: string;
  notes: string | null;
  game_name: string;
  team: number;
  score: number;
  elo_before: number;
  elo_after: number;
  opponents: Opponent[];
  teammates: string[];
  opponent_score: number;
  result: 'win' | 'loss' | 'draw';
}

interface HeadToHeadOpponent {
  opponent_id: number;
  opponent_name: string;
  game_id: number;
  game_name: string;
  wins: number;
  losses: number;
  draws: number;
  total_matches: number;
  net_skill: number;
  current_streak: string;
  last_played: string;
}

interface PlayerStats {
  player: {
    id: number;
    name: string;
    status: string;
    created_at: string;
    first_played_at: string | null;
    avatar_url?: string | null;
  };
  overallStats: {
    total_matches: number;
    total_wins: number;
    total_losses: number;
    total_draws: number;
    total_points_scored: number;
    total_points_conceded: number;
  };
  gameStats: GameStat[];
  recentMatches: RecentMatch[];
  allAchievements: AllAchievement[];
}

function formatGameName(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1).replace("-", " ");
}

export default function PlayerProfilePage() {
  const params = useParams();
  const router = useRouter();
  const playerId = params.id as string;
  // Redesign profile tabs: overview / achievements / matches
  const [tab, setTab] = useState<'overview' | 'achievements' | 'matches'>('overview');
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Game + season scope are global (GameContext): the profile shows the
  // leaderboard-selected game in the app-wide season view. No page-local
  // scope controls (GameTabBar / season select were removed with the C5/Q5a
  // shaping decisions).
  const { selectedGameId, seasonView } = useSelectedGame();

  // Scope params for stats/head-to-head fetches
  const scopeParams = seasonView === 'alltime'
    ? '&scope=alltime'
    : seasonView !== 'current'
      ? `&season_id=${seasonView}`
      : '';
  const [headToHeadData, setHeadToHeadData] = useState<Map<string, HeadToHeadOpponent[]>>(new Map());
  const [headToHeadLoading, setHeadToHeadLoading] = useState<Set<string>>(new Set());
  const [expandedGames, setExpandedGames] = useState<Set<number>>(new Set());
  // Hero + summary strip extras: rank in the viewed game and the gambling P&L
  const [rank, setRank] = useState<number | null>(null);
  const [gamblerSummary, setGamblerSummary] = useState<{ balance: number; net: number } | null>(null);

  // Rank = position in the viewed game's leaderboard (client-side lookup —
  // the same payload the leaderboard page uses).
  useEffect(() => {
    if (selectedGameId === null) return setRank(null);
    fetch(`/api/leaderboard?game_id=${selectedGameId}${scopeParams}`)
      .then(res => res.json())
      .then((board: { player_id: number }[]) => {
        const idx = board.findIndex(e => e.player_id === Number(playerId));
        setRank(idx >= 0 ? idx + 1 : null);
      })
      .catch(() => setRank(null));
  }, [playerId, selectedGameId, seasonView]);

  // Moose bucks net (public per-player gambling summary)
  useEffect(() => {
    fetch(`/api/gambling/player-stats?player_id=${playerId}`)
      .then(res => (res.ok ? res.json() : null))
      .then(d => setGamblerSummary(d?.summary ?? null))
      .catch(() => setGamblerSummary(null));
  }, [playerId]);

  useEffect(() => {
    fetch(`/api/player-stats?player_id=${playerId}${scopeParams}`)
      .then((res) => {
        if (!res.ok) throw new Error("Player not found");
        return res.json();
      })
      .then((data) => {
        setStats(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [playerId, seasonView]);

  // Cache keyed by game+scope — a scope switch (all-time / season) changes the
  // data, and a game-only key kept serving the previous scope's rivals table.
  const h2hKey = (gameId: number) => `${gameId}|${scopeParams || 'current'}`;

  const loadHeadToHead = (gameId: number) => {
    const key = h2hKey(gameId);
    if (headToHeadData.has(key) || headToHeadLoading.has(key)) return;

    setHeadToHeadLoading(prev => new Set(prev).add(key));
    fetch(`/api/head-to-head?player_id=${playerId}&game_id=${gameId}${scopeParams}`)
      .then(res => res.json())
      .then(data => {
        setHeadToHeadData(prev => {
          const next = new Map(prev);
          next.set(key, data.opponents || []);
          return next;
        });
      })
      .catch(err => console.error('Failed to load head-to-head:', err))
      .finally(() => {
        setHeadToHeadLoading(prev => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      });
  };

  // Load head-to-head data when a specific game tab is selected
  useEffect(() => {
    if (selectedGameId !== null) {
      loadHeadToHead(selectedGameId);
    }
  }, [selectedGameId, seasonView, scopeParams]);

  // Group matches by game
  const matchesByGame: Record<number, RecentMatch[]> = {};
  if (stats) {
    for (const match of stats.recentMatches) {
      if (!matchesByGame[match.game_id]) {
        matchesByGame[match.game_id] = [];
      }
      matchesByGame[match.game_id].push(match);
    }
  }

  // Compute overall achievement progress (distinct IDs earned across any game)
  const allAchievementIds = new Set(stats?.allAchievements.map(a => a.id) || []);
  const distinctUnlockedIds = new Set<number>();
  if (stats) {
    for (const game of stats.gameStats) {
      for (const a of game.achievements) {
        distinctUnlockedIds.add(a.achievement_id);
      }
    }
  }
  const achievementTotal = stats?.allAchievements.length || 0;
  const achievementUnlocked = distinctUnlockedIds.size;

  // Compute per-game achievement unlocked counts for the tab
  const gameAchievementCounts = new Map<number, number>();
  if (stats) {
    for (const game of stats.gameStats) {
      gameAchievementCounts.set(game.game_id, game.achievements.length);
    }
  }

  // For the header ring, when a specific game is selected, show that game's count
  const headerUnlocked = selectedGameId !== null && stats
    ? (stats.gameStats.find(g => g.game_id === selectedGameId)?.achievements.length || 0)
    : achievementUnlocked;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="max-w-2xl mx-auto p-8">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center">
          <div className="text-4xl mb-3">😕</div>
          <div className="text-red-700 font-semibold mb-2">{error || "Player not found"}</div>
          <button
            onClick={() => router.push("/players")}
            className="text-primary hover:underline font-medium"
          >
            ← Back to Players
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Back link */}
      <Link
        href="/players"
        className="inline-flex items-center gap-2 text-gray-500 hover:text-primary transition-colors mb-6"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Back to Players
      </Link>

      {/* Player header — redesign profile hero */}
      <PlayerHeader
        player={stats.player}
        rank={rank}
        rating={selectedGameId !== null ? stats.gameStats.find(g => g.game_id === selectedGameId)?.elo ?? null : null}
        contextLabel={
          selectedGameId !== null && stats.gameStats.length > 0
            ? `${(() => {
                const g = stats.gameStats.find(x => x.game_id === selectedGameId);
                return g ? g.game_name.charAt(0).toUpperCase() + g.game_name.slice(1).replace("-", " ") : "";
              })()}`
            : "Office games"
        }
        achievementUnlocked={headerUnlocked}
        achievementTotal={achievementTotal}
        onStatusChange={(newStatus) => {
          setStats({ ...stats, player: { ...stats.player, status: newStatus } });
        }}
        onAvatarChange={(avatarUrl) => {
          setStats({ ...stats, player: { ...stats.player, avatar_url: avatarUrl } });
        }}
      />

      {/* Redesign profile summary strip (viewed game + gambling net) */}
      {selectedGameId !== null && stats.gameStats.filter(g => g.game_id === selectedGameId).map((game) => {
        const totalGames = game.wins + game.losses + game.draws;
        const winRate = totalGames > 0 ? Math.round((game.wins / totalGames) * 100) : 0;
        const form = (matchesByGame[game.game_id] || []).slice(0, 5);
        const diff = game.points_scored - game.points_conceded;
        return (
          <section className="profile-summary mb-6" key={game.game_id}>
            <div>
              <span>RECORD</span>
              <strong>{game.wins}–{game.losses}{game.draws > 0 ? `–${game.draws}` : ""}</strong>
              <small>{winRate}% WIN RATE · {totalGames} MATCHES</small>
            </div>
            <div>
              <span>CURRENT FORM</span>
              {form.length > 0 ? (
                <strong className="form-run">
                  {form.map(m => (
                    <i key={m.id} className={m.result === "win" ? "" : m.result === "loss" ? "lost" : "drew"}>
                      {m.result === "win" ? "W" : m.result === "loss" ? "L" : "D"}
                    </i>
                  ))}
                </strong>
              ) : (
                <strong>—</strong>
              )}
              <small>{game.current_streak ? `${game.current_streak} STREAK` : "NO MATCHES YET"}</small>
            </div>
            <div>
              <span>POINT DIFFERENCE</span>
              <strong className={diff >= 0 ? "positive" : ""}>
                {diff >= 0 ? "+" : ""}{diff}
              </strong>
              <small>{game.points_scored} FOR · {game.points_conceded} AGAINST</small>
            </div>
            <div>
              <span>MOOSE BUCKS P/L</span>
              <strong className={gamblerSummary && gamblerSummary.net >= 0 ? "positive" : ""}>
                {gamblerSummary ? `${gamblerSummary.net >= 0 ? "+" : ""}${gamblerSummary.net.toLocaleString()}` : "—"}
              </strong>
              <small>{gamblerSummary ? `${gamblerSummary.balance.toLocaleString()} MB BALANCE` : "NO GAMBLES PLAYED"}</small>
            </div>
          </section>
        );
      })}

      {/* Career Highlights */}
      <CareerHighlights
        gameStats={stats.gameStats}
        totalAchievementsUnlocked={achievementUnlocked}
        totalAchievementsPossible={achievementTotal}
      />

      {/* Redesign profile tabs (single-game view) */}
      {selectedGameId !== null && stats.gameStats.some(g => g.game_id === selectedGameId) && (() => {
        const game = stats.gameStats.find(g => g.game_id === selectedGameId);
        const gameMatchCount = matchesByGame[selectedGameId]?.length ?? 0;
        return (
          <nav className="profile-tabs" aria-label="Player profile sections">
            {([
              ["overview", "Overview", null],
              ["achievements", "Achievements", `${game ? game.achievements.length : 0}/${achievementTotal}`],
              ["matches", "Matches", String(gameMatchCount)],
            ] as const).map(([key, label, badge]) => (
              <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
                {label}
                {badge && <span>{badge}</span>}
              </button>
            ))}
          </nav>
        );
      })()}

      {/* Game Content */}
      {stats.gameStats.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-2xl shadow-lg">
          <div className="text-6xl mb-4">🎮</div>
          <p className="text-gray-500 text-lg">No games played yet</p>
          <Link
            href="/matches/new"
            className="inline-block mt-4 px-6 py-3 bg-primary text-white rounded-xl font-semibold hover:bg-primary-hover transition-all shadow-lg hover:shadow-xl"
          >
            Record First Match
          </Link>
        </div>
      ) : selectedGameId !== null ? (
        /* Single game view — the active tab slices it */
        stats.gameStats.filter(g => g.game_id === selectedGameId).map((game) => (
          <GameSection
            key={game.game_id + tab}
            game={game}
            tab={tab}
            playerId={parseInt(playerId)}
            recentMatches={matchesByGame[game.game_id] || []}
            headToHeadData={headToHeadData}
            headToHeadLoading={headToHeadLoading}
            allAchievements={stats.allAchievements}
          />
        ))
      ) : (
        /* All games view — collapsed summaries */
        <div className="space-y-3">
          {stats.gameStats.map((game) => {
            const isExpanded = expandedGames.has(game.game_id);
            const unlockedCount = game.achievements.length;
            const gameMatches = matchesByGame[game.game_id] || [];

            return (
              <div key={game.game_id} className="bg-card rounded-2xl shadow-lg overflow-hidden">
                {/* Game header - clickable */}
                <button
                  onClick={() => {
                    setExpandedGames(prev => {
                      const next = new Set(prev);
                      if (next.has(game.game_id)) {
                        next.delete(game.game_id);
                      } else {
                        next.add(game.game_id);
                        loadHeadToHead(game.game_id);
                      }
                      return next;
                    });
                  }}
                  className="w-full px-6 py-4 bg-gradient-to-r from-slate-100 to-slate-50 hover:from-slate-150 hover:to-slate-100 transition-colors flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    {game.image_url ? (
                      <img
                        src={game.image_url}
                        alt={game.game_name}
                        className="w-8 h-8 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-slate-400 to-slate-500 flex items-center justify-center text-white text-sm">
                        🎮
                      </div>
                    )}
                    <h2 className="text-xl font-bold text-gray-900">
                      {formatGameName(game.game_name)}
                    </h2>
                    <span className="text-sm text-gray-500">
                      {game.score_type === 'best_of' ? `Best of ${game.score_value}` : `First to ${game.score_value}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-amber-600 font-medium">🏅 {unlockedCount}/{achievementTotal}</span>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold font-mono text-primary">{game.elo.toFixed(3)}</div>
                      <div className="text-xs text-gray-500">Rating</div>
                    </div>
                    <svg
                      className={`w-5 h-5 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </button>

                {/* Expanded content - reuse GameSection content */}
                {isExpanded && (
                  <GameSection
                    game={game}
                    playerId={parseInt(playerId)}
                    recentMatches={gameMatches}
                    headToHeadData={headToHeadData}
                    headToHeadLoading={headToHeadLoading}
                    allAchievements={stats.allAchievements}
                    showHeader={false}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Gambling record — overview tab only */}
      {tab === 'overview' && <GamblingSection playerId={parseInt(playerId)} />}
    </div>
  );
}