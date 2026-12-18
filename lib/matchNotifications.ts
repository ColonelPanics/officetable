// The post-match Google Chat card, shared by every flow that records a
// match: plain match records (app/api/matches) and gamble settles
// (lib/gamble). A settled gamble gets this full card (face-off, elo swing,
// achievements, punditry) with the gamble's money lines appended, instead of
// a brief gamble-only card.
//
// Fire-and-forget: callers use .catch(console.error) — a webhook failure
// must never fail a recorded match or a settled transaction.

import db from './db';
import { sendGoogleChatNotification, buildMatchNotification } from './notifications';
import { getAchievementsForMatch } from './achievements';
import { getPunditryForMatch } from './punditry';
import { getCurrentSeason, getSeason } from './seasons';
import type { MatchNotification } from './notifications';

export interface MatchResultNotificationInput {
  gameId: number;
  matchId: number;
  teams: { team: number; player_ids: number[]; score: number }[];
  notes?: string | null;
  skillChanges: Map<number, { before: number; after: number; change: number }>;
  achievementPayouts?: Map<number, number>;
  seasonId?: number;
  /** Rank snapshot captured BEFORE the match's Elo update (captureRanks). */
  rankBefore?: Map<number, number>;
  /** Extra prebuilt HTML lines rendered on the card (gamble money etc.). */
  settleLines?: string[];
}

/**
 * Rank snapshot against the same table the leaderboard shows: retired AND
 * inactive players (no match within inactive_threshold_days) are hidden, so
 * they must not affect ranks. Call once BEFORE the match's Elo update
 * (rankBefore) and let the card diff against a fresh capture afterwards.
 */
export function captureRanks(gameId: number): Map<number, number> {
  const thresholdSetting = db.prepare(`SELECT value FROM settings WHERE key = 'inactive_threshold_days'`).get() as { value: string } | undefined;
  const inactiveThresholdDays = thresholdSetting ? parseInt(thresholdSetting.value, 10) : 60;
  const inactiveCutoffMs = Date.now() - inactiveThresholdDays * 24 * 60 * 60 * 1000;

  // Last match date per player in this game. For the after-shot this runs
  // post-insert, so the just-played match counts — same as the leaderboard.
  const lastMatchRows = db.prepare(`
    SELECT mp.player_id, MAX(m.played_at) as last_match_at
    FROM match_participants mp
    JOIN matches m ON mp.match_id = m.id
    WHERE m.game_id = ?
    GROUP BY mp.player_id
  `).all(gameId) as { player_id: number; last_match_at: string }[];
  const playerLastMatch = new Map<number, string>();
  for (const row of lastMatchRows) {
    playerLastMatch.set(row.player_id, row.last_match_at);
  }

  const isRanked = (playerId: number) => {
    const lastMatchAt = playerLastMatch.get(playerId);
    return lastMatchAt !== undefined && new Date(lastMatchAt.replace(' ', 'T')).getTime() >= inactiveCutoffMs;
  };

  // Rank-shift calc runs on the SEASON ledger (the live competition).
  const currentSeasonId = getCurrentSeason()?.id ?? 0;
  const rankings = db.prepare(`
    SELECT pr.player_id, pr.elo
    FROM player_ratings pr
    JOIN players p ON pr.player_id = p.id
    WHERE pr.game_id = ? AND pr.season_id = ? AND (p.status IS NULL OR p.status != 'retired')
    ORDER BY pr.elo DESC, p.name ASC
  `).all(gameId, currentSeasonId) as { player_id: number; elo: number }[];

  const map = new Map<number, number>();
  rankings
    .filter(row => isRanked(row.player_id))
    .forEach((row, index) => map.set(row.player_id, index + 1));
  return map;
}

/** Build + send the full match card. Never throws into the caller's flow —
 *  network errors reject on the returned promise; db errors throw (callers
 *  wrap in .catch anyway). */
export async function sendMatchResultNotification(input: MatchResultNotificationInput): Promise<void> {
  const game = db.prepare('SELECT name, image_url FROM games WHERE id = ?').get(input.gameId) as { name: string; image_url?: string | null } | undefined;
  if (!game) return;

  const playerIds = input.teams.flatMap(t => t.player_ids);
  const players = playerIds.length
    ? db.prepare(`SELECT id, name, avatar_url FROM players WHERE id IN (${playerIds.map(() => '?').join(',')})`)
      .all(...playerIds) as { id: number; name: string; avatar_url: string | null }[]
    : [];
  const playerNameMap = new Map(players.map(p => [p.id, p.name]));

  // Build avatar URLs for players that have one. Avatar URLs are external
  // links, so they're embeddable by Chat wherever the app is hosted.
  const playerAvatarMap = new Map<number, string>();
  for (const p of players) {
    if (p.avatar_url) {
      playerAvatarMap.set(p.id, p.avatar_url);
    }
  }

  // Rank shift: positive = moved up (lower number is better). Players who
  // were unranked before (e.g. returning after a break) get no shift shown.
  const rankChanges = new Map<number, number>();
  if (input.rankBefore) {
    const rankAfter = captureRanks(input.gameId);
    for (const playerId of playerIds) {
      const before = input.rankBefore.get(playerId);
      const after = rankAfter.get(playerId);
      if (before === undefined || after === undefined) continue;
      rankChanges.set(playerId, before - after);
    }
  }

  // Achievements earned in this match (payout shown once per player —
  // achievementPayouts holds each player's TOTAL paid for the match).
  const payoutShown = new Set<number>();
  const matchAchievements = getAchievementsForMatch(input.matchId);
  const matchAchievementsWithPayout = matchAchievements.map(a => {
    const firstForPlayer = !payoutShown.has(a.player_id);
    payoutShown.add(a.player_id);
    return { ...a, payout: firstForPlayer ? input.achievementPayouts?.get(a.player_id) : undefined };
  });

  // Punditry facts; R8 all-time records get their own 🏆 section so the
  // punditry block carries the remaining notable lines only.
  const punditryFacts = getPunditryForMatch(input.matchId);
  const notablePunditry = punditryFacts.filter(p => p.notable);
  const ALLTIME_RECORD_TYPES = new Set(['highest_skill', 'lowest_skill', 'longest_win_streak', 'longest_lose_streak']);
  const allTimeRecords = notablePunditry
    .filter(p => p.scope === 'all-time' && ALLTIME_RECORD_TYPES.has(p.type))
    .map(p => ({ description: p.description }));
  const notableNonRecordPunditry = notablePunditry
    .filter(p => !(p.scope === 'all-time' && ALLTIME_RECORD_TYPES.has(p.type)));

  const notification: MatchNotification = buildNotification(input, game, playerNameMap, playerAvatarMap, rankChanges, matchAchievementsWithPayout, notableNonRecordPunditry, allTimeRecords);
  if (input.settleLines?.length) notification.settleLines = input.settleLines;

  await sendGoogleChatNotification(notification);
}

function buildNotification(
  input: MatchResultNotificationInput,
  game: { name: string; image_url?: string | null },
  playerNameMap: Map<number, string>,
  playerAvatarMap: Map<number, string>,
  rankChanges: Map<number, number>,
  matchAchievementsWithPayout: { player_id: number; achievement_name: string; achievement_icon: string | null; payout?: number }[],
  notableNonRecordPunditry: { description: string; scope?: string; notable?: boolean }[],
  allTimeRecords: { description: string }[],
): MatchNotification {
  return buildMatchNotification(
    game.name,
    input.matchId,
    input.teams.map(t => ({ player_ids: t.player_ids, score: t.score })),
    playerNameMap,
    input.skillChanges,
    game.image_url,
    input.notes,
    rankChanges,
    matchAchievementsWithPayout.map(a => ({
      playerId: a.player_id,
      achievementName: a.achievement_name,
      achievementIcon: a.achievement_icon,
      payout: a.payout,
    })),
    notableNonRecordPunditry.map(p => ({ description: p.description, scope: p.scope, notable: true })),
    playerAvatarMap,
    input.seasonId != null ? (getSeason(input.seasonId)?.name ?? null) : null,
    allTimeRecords,
  );
}
