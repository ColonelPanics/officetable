"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useSelectedGame } from "@/lib/hooks/useSelectedGame";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Icon } from "@/components/icons";
import { SeasonalDecor } from "@/components/SeasonalDecor";
import { TrendSparkline } from "@/components/TrendSparkline";
import type { LeaderboardEntry } from "@/lib/types";
import type { SeasonalTheme } from "@/lib/seasonalTheme";
import { NO_SEASONAL_THEME } from "@/lib/seasonalTheme";
import { useSeasonalEffects } from "@/lib/hooks/useSeasonalEffects";
import type { GameStats, GameRecords } from "@/lib/data";

interface LeaderboardClientProps {
  initialGameId: number;
  /** Scope the SSR data was rendered in, `${game}:${current|alltime|season:<id>}` */
  initialScopeKey: string;
  initialLeaderboard: LeaderboardEntry[];
  initialStats: GameStats;
  initialRecords: GameRecords;
  currentSeasonId: number;
  seasonalTheme: SeasonalTheme;
}

/**
 * Small inline control next to the seasonal badge: lets people silence the
 * festive effects without a trip to Settings, or undo it if they have.
 */
function SeasonalInlineToggle({
  theme,
  enabled,
  onToggle,
}: {
  theme: SeasonalTheme;
  enabled: boolean;
  onToggle: () => void;
}) {
  if (enabled) {
    return (
      <button
        onClick={onToggle}
        title="Hide seasonal flair (your preference is saved per browser — re-enable any time in Settings)"
        className="text-xs text-gray-400 hover:text-gray-600 transition-colors ml-0.5"
      >
        ✕
      </button>
    );
  }
  return (
    <button
      onClick={onToggle}
      title="Seasonal flair is switched off for this browser — click to bring it back"
      className="text-xs text-gray-400 hover:text-gray-600 transition-colors underline decoration-dotted underline-offset-4"
    >
      {theme.titleEmoji} Seasonal flair hidden — show
    </button>
  );
}

interface SeasonInfo {
  id: number;
  name: string;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  is_queued?: boolean;
}

/** Parse a DB datetime string (UTC) for display/countdowns. */
function parseDbDate(dateStr: string): Date {
  return new Date(`${dateStr.replace(' ', 'T')}Z`);
}

function formatDbDate(dateStr: string): string {
  return parseDbDate(dateStr).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

interface EmptyStateProps {
  seasonView: 'current' | 'alltime' | number;
  viewedSeason: SeasonInfo | null;
  selectedGameId: number | null;
  /** Matches played in the viewed season (0 for other scopes). */
  seasonMatchCount: number;
  /** Ticking clock from the parent (client-only; null at first paint). */
  now: Date | null;
}

/**
 * Empty leaderboard, with season-aware explanations:
 *  - an upcoming (queued, not-yet-started) season → big countdown;
 *  - the current season with no games yet → "be the first to play";
 *  - the current season with games but everyone inactive → nudge to filters;
 *  - anything else (all-time, closed season with no games) → generic.
 */
function LeaderboardEmptyState({
  seasonView,
  viewedSeason,
  selectedGameId,
  seasonMatchCount,
  now,
}: EmptyStateProps) {
  const recordingLink = selectedGameId !== null ? `/matches/new?game=${selectedGameId}` : '/matches/new';

  // Big countdown for a queued season that hasn't begun
  if (viewedSeason && now) {
    const startsAt = parseDbDate(viewedSeason.start_date).getTime();
    const nowMs = now.getTime();
    if (startsAt > nowMs) {
      const ms = startsAt - nowMs;
      const units = [
        { value: Math.floor(ms / 86400000), label: 'days' },
        { value: Math.floor((ms % 86400000) / 3600000), label: 'hours' },
        { value: Math.floor((ms % 3600000) / 60000), label: 'minutes' },
        { value: Math.floor((ms % 60000) / 1000), label: 'seconds' },
      ];

      return (
        <div className="bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl shadow-lg p-10 text-center text-white">
          <div className="text-6xl mb-4">🎉</div>
          <h2 className="text-2xl font-bold mb-1">
            {viewedSeason.name} kicks off {formatDbDate(viewedSeason.start_date)}
          </h2>
          <p className="text-white/85 mb-8">Everyone starts from zero — a clean slate for glory.</p>
          <div className="flex justify-center gap-3">
            {units.map((unit) => (
              <div key={unit.label} className="bg-card/15 rounded-xl px-5 py-4 min-w-[80px]">
                <div className="text-4xl font-bold tabular-nums">{unit.value}</div>
                <div className="text-xs uppercase tracking-wide text-white/85 mt-1">{unit.label}</div>
              </div>
            ))}
          </div>
        </div>
      );
    }
  }

  // Current season, live but empty: rally cry (or inactive nudge if games exist)
  if (viewedSeason?.is_current || seasonView === 'current') {
    if (seasonMatchCount > 0) {
      return (
        <div className="bg-card rounded-2xl shadow-lg p-10 text-center">
          <div className="text-6xl mb-4">💤</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Everyone&apos;s gone quiet...</h2>
          <p className="text-gray-500 mb-2">
            {seasonMatchCount.toLocaleString()} {seasonMatchCount === 1 ? 'match was' : 'matches were'} played in{' '}
            {viewedSeason?.name ?? 'this season'}, but no one has played within the last 60 days.
          </p>
          <p className="text-gray-400 text-sm mb-6">
            Tick “Show inactive players” above to bring them back — or better, get everyone playing again!
          </p>
          <Link
            href={recordingLink}
            className="inline-block bg-primary text-white px-6 py-3 rounded-xl font-semibold hover:bg-primary-hover transition-colors shadow-lg hover:shadow-xl"
          >
            ⚡ Record a Match
          </Link>
        </div>
      );
    }

    return (
      <div className="bg-card rounded-2xl shadow-lg p-10 text-center">
        <div className="text-6xl mb-4">🏁</div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">
          {viewedSeason ? `${viewedSeason.name} is live!` : 'A new season is live!'}
        </h2>
        <p className="text-gray-500 mb-6">
          Zero games played — everyone&apos;s at zero skill. Be the first to add one!
        </p>
        <Link
          href={recordingLink}
          className="inline-block bg-primary text-white px-6 py-3 rounded-xl font-semibold hover:bg-primary-hover transition-colors shadow-lg hover:shadow-xl"
        >
          ⚡ Record the First Match
        </Link>
      </div>
    );
  }

  // All-time / closed season / nothing loaded yet
  const seasonName = seasonView === 'alltime' ? null : viewedSeason?.name ?? null;
  return (
    <div className="bg-card rounded-2xl shadow-lg p-10 text-center">
      <div className="text-6xl mb-4">🏏</div>
      <h2 className="text-2xl font-bold text-gray-900 mb-2">Nothing on the board yet</h2>
      {seasonName ? (
        <p className="text-gray-500 mb-6">No games were played in {seasonName}.</p>
      ) : (
        <p className="text-gray-500 mb-6">
          No players on the leaderboard yet.{' '}
          <Link href="/players" className="text-primary hover:underline">
            Add players
          </Link>{' '}
          and record some matches!
        </p>
      )}
      <Link
        href={recordingLink}
        className="inline-block bg-primary text-white px-6 py-3 rounded-xl font-semibold hover:bg-primary-hover transition-colors shadow-lg hover:shadow-xl"
      >
        ⚡ Record a Match
      </Link>
    </div>
  );
}

interface LatestMatch {
  id: number;
  played_at: string;
  game_name: string;
  participants: { player_name: string; team: number; score: number }[];
}

/** "2h ago"-style relative age for the latest-result card. */
function relTime(iso: string): string {
  const secs = (Date.now() - new Date(iso).getTime()) / 1000;
  if (isNaN(secs) || secs < 0) return 'just now';
  if (secs < 3600) return `${Math.max(1, Math.floor(secs / 60))}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

function gameName(name: string): string {
  return name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

export default function LeaderboardClient({
  initialScopeKey,
  initialLeaderboard,
  initialStats,
  initialRecords,
  currentSeasonId,
  seasonalTheme,
}: LeaderboardClientProps) {
  const { selectedGameId, selectedGame, games, seasonView, currentSeasonId: ctxCurrentSeasonId } = useSelectedGame();
  // The context loads seasons async — fall back to the server-rendered prop
  // until it lands, so the first paint already knows the season.
  const { enabled: seasonalEnabled, setEnabled: setSeasonalEnabled } = useSeasonalEffects();
  // null = preference not loaded yet; treat as enabled so the hydration
  // render matches what the server produced
  const seasonalOn = seasonalEnabled !== false;
  // All render-time seasonal styling flows through this: it becomes the
  // plain/slate theme when the user has seasonal effects switched off
  const effectiveTheme = seasonalOn ? seasonalTheme : NO_SEASONAL_THEME;
  const [leaderboard, setLeaderboard] = useState(initialLeaderboard);
  const [gameStats, setGameStats] = useState(initialStats);
  const [gameRecords, setGameRecords] = useState(initialRecords);
  const [loading, setLoading] = useState(false);
  // Scope of the data on screen: SSR data matches initialScopeKey, so the
  // mount refetch (same scope) does not flash a skeleton over it.
  const renderedScopeRef = useRef(initialScopeKey);
  const [showRetired, setShowRetired] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  // Front card of the quick row: the newest result in the viewed scope.
  const [latest, setLatest] = useState<LatestMatch | null>(null);
  const [seasons, setSeasons] = useState<SeasonInfo[]>([]);
  // Season scope is global (GameContext); the leaderboard renders it, it does
  // not own it. `seasons` here only feeds the banner + countdown refresh.
  // Ticking clock for the next-season countdown (client-only to avoid hydration issues)
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const loadSeasons = () =>
      fetch('/api/seasons')
        .then(res => res.json())
        .then(data => {
          setSeasons(data.seasons || []);
        })
        .catch(err => console.error('Failed to load seasons:', err));
    loadSeasons();

    // Tick every second for the countdown; refresh the season list (which
    // may have gained a queued next season) roughly every minute
    let lastSeasonsLoad = Date.now();
    const interval = setInterval(() => {
      setNow(new Date());
      if (Date.now() - lastSeasonsLoad > 60000) {
        lastSeasonsLoad = Date.now();
        loadSeasons();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fetch data when selected game or season scope changes
  useEffect(() => {
    if (selectedGameId === null) return;

    const scopeParams = seasonView === 'alltime'
      ? '&scope=alltime'
      : seasonView !== 'current'
        ? `&season_id=${seasonView}`
        : '';

    fetch(`/api/matches?limit=1&game_id=${selectedGameId}${scopeParams}`)
      .then(res => res.json())
      .then(d => setLatest(d.matches?.[0] ?? null))
      .catch(() => setLatest(null));

    const scopeKey = `${selectedGameId}:${typeof seasonView === 'number' ? `season:${seasonView}` : seasonView}`;

    async function fetchData() {
      if (scopeKey !== renderedScopeRef.current) setLoading(true);
      try {
        const [leaderboardData, statsData, recordsData] = await Promise.all([
          fetch(`/api/leaderboard?game_id=${selectedGameId}&include_retired=${showRetired}&include_inactive=${showInactive}${scopeParams}`).then(res => res.json()),
          fetch(`/api/game-stats?game_id=${selectedGameId}${scopeParams}`).then(res => res.json()),
          fetch(`/api/game-records?game_id=${selectedGameId}${scopeParams}`).then(res => res.json())
        ]);
        setLeaderboard(leaderboardData);
        if (statsData && !statsData.error) setGameStats(statsData);
        setGameRecords(recordsData);
      } finally {
        renderedScopeRef.current = scopeKey;
        setLoading(false);
      }
    }

    fetchData();
  }, [selectedGameId, showRetired, showInactive, seasonView]);

  // Resolve the season being viewed + metadata for the banner
  const resolvedCurrentSeasonId = ctxCurrentSeasonId ?? currentSeasonId;
  const viewedSeasonId = seasonView === 'alltime'
    ? null
    : seasonView === 'current'
      ? resolvedCurrentSeasonId
      : seasonView;
  const viewedSeason = viewedSeasonId !== null
    ? seasons.find(s => s.id === viewedSeasonId) ?? null
    : null;
  // Queued (not-yet-started) season for the countdown
  const nextSeason = seasons.find(s => parseDbDate(s.start_date) > (now ?? new Date(0))) ?? null;
  // Don't double up the countdown banner when the big empty-state card covers it
  const countdownInView = !(viewedSeason && nextSeason && viewedSeason.id === nextSeason.id);

  return (
    <div>
      <SeasonalDecor theme={effectiveTheme} />

      {/* Redesign season banner with live countdown to the next season */}
      <section className="season-banner mb-8">
        <div>
          <div className="eyebrow flex items-center flex-wrap gap-x-2">
            <span className="pulse-dot" />
            {selectedGame ? <span>{gameName(selectedGame.name)}</span> : <span>OFFICE TABLE</span>}
            <span>·</span>
            <span>{(viewedSeason?.name ?? 'ALL TIME').toUpperCase()}</span>
            {effectiveTheme.id !== 'none' && (
              <span
                className={`bg-gradient-to-r ${effectiveTheme.badgeGradient} text-white text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider`}
                title={`Seasonal flair — ${effectiveTheme.label}`}
              >
                {effectiveTheme.label}
              </span>
            )}
            {seasonalTheme.id !== 'none' && (
              <SeasonalInlineToggle
                theme={seasonalTheme}
                enabled={seasonalOn}
                onToggle={() => setSeasonalEnabled(!seasonalOn)}
              />
            )}
          </div>
          <h1 className="text-3xl">
            Every result<br /><em>goes on record.</em>
          </h1>
          {gameStats && (
            <p className="sub">
              <strong>{gameStats.total_matches.toLocaleString()} matches</strong> played · {gameStats.active_players} active players
              {' · '}the table forgets nothing.
            </p>
          )}
        </div>
        {nextSeason && now && countdownInView && (
          <div className="countdown">
            <span className="count-label">NEXT SEASON</span>
            <div className="count-grid">
              {(() => {
                const ms = Math.max(0, parseDbDate(nextSeason.start_date).getTime() - now.getTime());
                const days = Math.floor(ms / 86400000);
                const hours = Math.floor((ms % 86400000) / 3600000);
                const minutes = Math.floor((ms % 3600000) / 60000);
                const pad = (n: number) => String(n).padStart(2, '0');
                return (
                  <>
                    <b>{pad(days)}<span>DAYS</span></b><i>:</i>
                    <b>{pad(hours)}<span>HRS</span></b><i>:</i>
                    <b>{pad(minutes)}<span>MIN</span></b>
                  </>
                );
              })()}
            </div>
            <div className="count-foot">
              <span>{nextSeason.name}</span>
              <span>{formatDbDate(nextSeason.start_date)}</span>
            </div>
          </div>
        )}
      </section>

      {/* Redesign quick actions row */}
      <section className="quick-row mb-8">
        <Link className="live-cta" href="/matches/live">
          <span className="live-icon"><Icon name="bolt" /></span>
          <span><small>LIVE SCORER</small><span className="cta-title">Record live</span></span>
          <Icon name="chevron" />
        </Link>
        <Link
          className="recent-card"
          href={latest ? `/matches/${latest.id}` : '/matches'}
        >
          {latest ? (() => {
            const teamOf = (t: number) => latest.participants.filter(p => p.team === t);
            const red = teamOf(0);
            const blue = teamOf(1);
            const names = (ps: typeof red) => ps.map(p => p.player_name).join(' & ');
            return (
              <>
                <span className="live-chip"><i /> LATEST RESULT · {relTime(latest.played_at).toUpperCase()}</span>
                <span className="team-name">{names(red)} <b>{red[0]?.score ?? 0}</b></span>
                <span className="versus">—</span>
                <span className="team-name"><b>{blue[0]?.score ?? 0}</b> {names(blue)}</span>
                <span className="watch">View <Icon name="chevron" size={14} /></span>
              </>
            );
          })() : (
            <>
              <span className="live-chip"><i /> FULL RECORD</span>
              <span className="card-title">Match history</span>
              <span className="watch">
                {gameStats ? `${gameStats.total_matches.toLocaleString()} results` : 'Browse'} <Icon name="chevron" size={14} />
              </span>
            </>
          )}
        </Link>
        <Link className="daily-card" href="/ladder-history">
          <span className="eyebrow">TIME MACHINE</span>
          <p>Step back through the ladder — the table, exactly as it stood.</p>
          <span className="watch" style={{ marginLeft: 0 }}>Open <Icon name="chevron" size={14} /></span>
        </Link>
      </section>

      {gameStats && (
        <section className="stat-row mb-8">
          <div className="stat-card">
            <small>MATCHES</small>
            <b>{gameStats.total_matches.toLocaleString()}</b>
          </div>
          <div className="stat-card">
            <small>ACTIVE PLAYERS</small>
            <b>{gameStats.active_players}</b>
            {gameStats.total_players > gameStats.active_players && (
              <span>{gameStats.total_players} on the roster</span>
            )}
          </div>
          <div className="stat-card">
            <small>RED SIDE POINTS</small>
            <b className="c-red">{gameStats.team0_points.toLocaleString()}</b>
          </div>
          <div className="stat-card">
            <small>BLUE SIDE POINTS</small>
            <b className="c-blue">{gameStats.team1_points.toLocaleString()}</b>
          </div>
        </section>
      )}

      {gameRecords && (
        <section className="board-panel mb-8">
          <div className="board-head">
            <div>
              <span className="eyebrow">GAME RECORDS{effectiveTheme.id !== 'none' ? ` · ${effectiveTheme.label.toUpperCase()}` : ''}</span>
              <h2>Record holders</h2>
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="record-grid">
              {gameRecords.peak_skill_ever && (
                <Link href={`/players/${gameRecords.peak_skill_ever.player_id}`} className="record-tile">
                  <small className="text-emerald-700">📈 PEAK SKILL</small>
                  <b>{gameRecords.peak_skill_ever.player_name}</b>
                  <span>{(gameRecords.peak_skill_ever.value as number).toFixed(0)} rating</span>
                </Link>
              )}
              {gameRecords.trough_skill_ever && (
                <Link href={`/players/${gameRecords.trough_skill_ever.player_id}`} className="record-tile">
                  <small className="text-red-700">📉 LOWEST SKILL</small>
                  <b>{gameRecords.trough_skill_ever.player_name}</b>
                  <span>{(gameRecords.trough_skill_ever.value as number).toFixed(0)} rating</span>
                </Link>
              )}
              {gameRecords.most_games && (
                <Link href={`/players/${gameRecords.most_games.player_id}`} className="record-tile">
                  <small className="text-blue-700">🎮 MOST GAMES</small>
                  <b>{gameRecords.most_games.player_name}</b>
                  <span>{gameRecords.most_games.value} played</span>
                </Link>
              )}
              {gameRecords.highest_win_rate && (
                <Link href={`/players/${gameRecords.highest_win_rate.player_id}`} className="record-tile">
                  <small className="text-amber-700">👑 BEST WIN %</small>
                  <b>{gameRecords.highest_win_rate.player_name}</b>
                  <span>{(gameRecords.highest_win_rate.value as number).toFixed(0)}% · min 20 games</span>
                </Link>
              )}
              {gameRecords.longest_win_streak && (
                <Link href={`/players/${gameRecords.longest_win_streak.player_id}`} className="record-tile">
                  <small className="text-green-700">🔥 WIN STREAK</small>
                  <b>{gameRecords.longest_win_streak.player_name}</b>
                  <span>{gameRecords.longest_win_streak.value} in a row</span>
                </Link>
              )}
              {gameRecords.longest_lose_streak && (
                <Link href={`/players/${gameRecords.longest_lose_streak.player_id}`} className="record-tile">
                  <small className="text-rose-700">💔 LOSE STREAK</small>
                  <b>{gameRecords.longest_lose_streak.player_name}</b>
                  <span>{gameRecords.longest_lose_streak.value} in a row</span>
                </Link>
              )}
              {gameRecords.longest_unbeaten_streak && (
                <Link href={`/players/${gameRecords.longest_unbeaten_streak.player_id}`} className="record-tile">
                  <small className="text-cyan-700">🛡️ UNBEATEN</small>
                  <b>{gameRecords.longest_unbeaten_streak.player_name}</b>
                  <span>{gameRecords.longest_unbeaten_streak.value} straight</span>
                </Link>
              )}
              {gameRecords.biggest_skill_gain && (
                <Link href={`/players/${gameRecords.biggest_skill_gain.player_id}`} className="record-tile">
                  <small className="text-lime-700">🚀 BIGGEST GAIN</small>
                  <b>{gameRecords.biggest_skill_gain.player_name}</b>
                  <span>+{(gameRecords.biggest_skill_gain.value as number).toFixed(0)} in one match</span>
                </Link>
              )}
              {gameRecords.biggest_skill_loss && (
                <Link href={`/players/${gameRecords.biggest_skill_loss.player_id}`} className="record-tile">
                  <small className="text-orange-700">💫 BIGGEST LOSS</small>
                  <b>{gameRecords.biggest_skill_loss.player_name}</b>
                  <span>−{(gameRecords.biggest_skill_loss.value as number).toFixed(0)} in one match</span>
                </Link>
              )}
            </div>
          </div>
        </section>
      )}
      <section className="board-panel">
        <div className="board-head">
          <div>
            <span className="eyebrow">{selectedGame ? gameName(selectedGame.name).toUpperCase() : 'LADDER'}</span>
            <h2>The standings</h2>
          </div>
          <div className="side-note">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showRetired}
                onChange={(e) => setShowRetired(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              RETIRED
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              INACTIVE
            </label>
          </div>
        </div>

        {!loading && leaderboard.length > 0 && (
          <div className="table-labels">
            <span>RANK / PLAYER</span><span>FORM</span><span>W–L–D</span><span>RATING</span>
          </div>
        )}

        {loading ? (
          <div className="px-6 py-6 text-sm text-gray-500">Loading…</div>
        ) : leaderboard.length === 0 ? (
          <LeaderboardEmptyState
            seasonView={seasonView}
            viewedSeason={viewedSeason}
            selectedGameId={selectedGameId}
            seasonMatchCount={seasonView === 'current' || viewedSeason?.is_current ? gameStats?.total_matches ?? 0 : 0}
            now={now}
          />
        ) : (
          <div className="player-list">
            {leaderboard.map((entry, index) => {
              const totalGames = entry.wins + entry.losses + entry.draws;
              const winRate = totalGames > 0 ? ((entry.wins / totalGames) * 100).toFixed(0) : "0";
              const isRetired = entry.status === 'retired';
              const isInactive = entry.is_inactive ?? false;
              const rank = index + 1;
              const netTrend = Math.round(entry.trend.reduce((a, b) => a + b, 0));
              const decimals = Math.abs(entry.elo - Math.trunc(entry.elo)).toFixed(3).slice(2);
              const daysSinceLastMatch = entry.last_match_at
                ? Math.floor((Date.now() - new Date(entry.last_match_at).getTime()) / (1000 * 60 * 60 * 24))
                : null;
              const lastPlayed = daysSinceLastMatch === null
                ? 'no matches yet'
                : daysSinceLastMatch === 0 ? 'played today' : `last played ${daysSinceLastMatch}d ago`;

              return (
                <Link
                  key={entry.player_id}
                  href={`/players/${entry.player_id}`}
                  className={`player-row ${rank === 1 ? 'first' : ''} ${isRetired || isInactive ? 'opacity-60' : ''}`}
                >
                  <span className="rank">
                    {rank === 1 ? <Icon name="trophy" size={19} /> : String(rank).padStart(2, '0')}
                  </span>
                  <span className="player">
                    <PlayerAvatar name={entry.player_name} avatarUrl={entry.avatar_url} size={40} ringClass="shadow-md" />
                    <span>
                      <strong className={isRetired ? 'line-through' : ''}>{entry.player_name}</strong>
                      <small>{lastPlayed}</small>
                    </span>
                    {isRetired && <span className="player-tag">RETIRED</span>}
                    {isInactive && !isRetired && <span className="player-tag gold">OUT {daysSinceLastMatch}D</span>}
                  </span>
                  <span className="form">
                    <TrendSparkline deltas={entry.trend} />
                    {entry.trend.length > 0 && (
                      <b className={netTrend >= 0 ? 'win' : 'loss'}>
                        {netTrend >= 0 ? `+${netTrend}` : netTrend} ELO
                      </b>
                    )}
                  </span>
                  <span className="record-cell">
                    <strong>{entry.wins}<span className="text-gray-400">–</span>{entry.losses}</strong>
                    <small>{entry.draws} draw{entry.draws === 1 ? '' : 's'} · {winRate}% win</small>
                  </span>
                  <span className="rating-cell">
                    <strong>{entry.elo < 0 ? '−' : ''}{Math.abs(Math.trunc(entry.elo))}</strong>
                    <small>.{decimals}</small>
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        <Link className="view-all" href="/ladder-history">
          VIEW FULL LADDER HISTORY <Icon name="arrow" size={15} />
        </Link>
      </section>
    </div>
  );
}