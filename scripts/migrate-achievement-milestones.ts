// One-shot prod migration for the milestone-achievement rework:
//   1. achievements.scope column ('alltime' default, 5 season-tier rows = 'season')
//   2. The 5 new season-tier milestone achievements (idempotent insert)
//   3. Description updates (all-time vs season wording)
//   4. Full achievement recalculation (backfills all-time unlocks for history)
//
// Safe to re-run: ALTER guarded by existence check, INSERT ... OR IGNORE,
// recalc wipes and replays player_achievements deterministically (pays nothing).
//
//   npx tsx scripts/migrate-achievement-milestones.ts [--skip-recalc]
import db from '../lib/db';
import { recalculateAllAchievements } from '../lib/achievements';

const hasColumn = db.prepare(`
  SELECT COUNT(*) as count FROM pragma_table_info('achievements') WHERE name = 'scope'
`).get() as { count: number };
if (hasColumn.count === 0) {
  db.exec(`ALTER TABLE achievements ADD COLUMN scope TEXT DEFAULT 'alltime'`);
  console.log('ok: added achievements.scope column');
} else {
  console.log('ok: achievements.scope column already exists');
}

db.exec(`UPDATE achievements SET scope = 'season' WHERE name IN (
  'warmed_up', 'season_regular', 'season_veteran', 'sparring_partner', 'back_on_track')`);
console.log(`ok: season scope set on ${(db.prepare(`SELECT COUNT(*) as count FROM achievements WHERE scope = 'season'`).get() as { count: number }).count} rows`);

const insertNew = db.prepare(`
  INSERT OR IGNORE INTO achievements (name, description, category, icon, scope) VALUES
  ('warmed_up', 'Play 10 games in a season', 'milestone', '🔥', 'season'),
  ('season_regular', 'Play 50 games in a season', 'milestone', '🎯', 'season'),
  ('season_veteran', 'Play 100 games in a season', 'milestone', '🎖️', 'season'),
  ('sparring_partner', 'Play 25 games against the same opponent in a season', 'milestone', '🥊', 'season'),
  ('back_on_track', 'Gain 50 skill points from your lowest point in a season', 'milestone', '🧗', 'season')
`);
insertNew.run();
console.log(`ok: season-tier achievement rows = ${(db.prepare(`SELECT COUNT(*) as count FROM achievements WHERE scope = 'season'`).get() as { count: number }).count}`);

const descriptions: [string, string][] = [
  ['mostly_harmless', 'Play 100 games all-time'],
  ['committed', 'Play 500 games all-time'],
  ['dangerous', 'Play 1,000 games all-time'],
  ['resident', 'Play 2,000 games all-time'],
  ['elite', 'Play 10,000 games all-time'],
  ['improver', 'Gain 100 skill points from your all-time lowest point'],
  ['comrades', 'Play 100 games against the same opponent all-time'],
];
for (const [name, description] of descriptions) {
  db.prepare('UPDATE achievements SET description = ? WHERE name = ?').run(description, name);
}
console.log('ok: milestone descriptions updated');

const skipRecalc = process.argv.includes('--skip-recalc');
if (!skipRecalc) {
  console.log('recalculating achievements for all games…');
  console.log(recalculateAllAchievements());
} else {
  console.log('recalc SKIPPED (--skip-recalc) — backfill has NOT been applied');
}
