import { useSelectedGame } from '@/lib/hooks/useSelectedGame';

interface AllAchievement {
  id: number;
  name: string;
  description: string;
  category: string;
  icon: string | null;
  /** Earn-ledger: 'alltime' = career totals; 'season' = resets each season. */
  scope?: string;
}

interface SeasonInfo {
  id: number;
  name: string;
  start_date: string;
  end_date: string | null;
  is_current?: boolean;
  is_queued?: boolean;
}

interface UnlockedDetail {
  count: number;
  first_earned_at: string;
  /** Comma-joined distinct season ids this entry was earned in (all-time rollup). */
  earned_season_ids?: string | null;
  /** Earn count inside the currently scoped season. */
  season_count?: number;
}

interface AchievementChecklistProps {
  allAchievements: AllAchievement[];
  unlockedIds: Set<number>;
  unlockedDetails: Map<number, UnlockedDetail>;
  /** Distinct achievements earned at least once in the currently scoped season. */
  seasonUnlockedCount?: number;
  /** Milestone-achievement counters in the view's scope (all-time or one season).
   *  detail is optional context next to the bar, e.g. the rival behind it. */
  milestoneProgress?: Record<string, { current: number; target: number; detail?: string }>;
}

const LOCK_ICON = (
  <svg className="w-4 h-4 text-gray-300" fill="currentColor" viewBox="0 0 20 20">
    <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
  </svg>
);

function AchievementCard({ achievement, isUnlocked, details, seasonsById, progress, isSeasonView }: {
  achievement: AllAchievement;
  isUnlocked: boolean;
  details?: UnlockedDetail;
  seasonsById: Map<number, string>;
  progress?: { current: number; target: number; detail?: string };
  isSeasonView: boolean;
}) {
  const displayName = achievement.name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const isSeasonScoped = achievement.scope === 'season';
  const earnedThisSeason = (details?.season_count ?? 0) > 0;
  // Season-scope card: earned before but not in the viewed season still shows
  // this view's progress toward earning it again.
  const showBar = progress && (!isUnlocked
    || (isSeasonScoped && isSeasonView && !earnedThisSeason));

  return (
    <div
      className={`rounded-xl p-3 border transition-all ${
        isUnlocked
          ? 'bg-card border-amber-200 shadow-sm hover:shadow-md'
          : 'bg-gray-50/50 border-dashed border-gray-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <span className={`text-xl flex-shrink-0 ${isUnlocked ? '' : 'grayscale opacity-30'}`}>
            {achievement.icon || '🏅'}
          </span>
          <div className="min-w-0">
            <div className={`font-medium text-sm leading-tight ${
              isUnlocked ? 'text-amber-900' : 'text-gray-400'
            }`}>
              {displayName}
            </div>
            <div className={`text-xs mt-0.5 leading-snug ${
              isUnlocked ? 'text-gray-600' : 'text-gray-400'
            }`}>
              {achievement.description}
            </div>
          </div>
        </div>
        {!isUnlocked && LOCK_ICON}
      </div>
      {showBar && (
        <div className="mt-1.5">
          <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div
              className={`h-full rounded-full ${isUnlocked ? 'bg-amber-400' : 'bg-blue-400'}`}
              style={{ width: `${Math.min(100, (progress!.current / progress!.target) * 100)}%` }}
            />
          </div>
          <div className="text-[10px] text-gray-400 mt-0.5">
            {isUnlocked ? 'this season: ' : ''}
            {progress!.detail && <span className="mr-1">{progress!.detail}</span>}
            {progress!.current.toLocaleString()} / {progress!.target.toLocaleString()}
          </div>
        </div>
      )}
      {isUnlocked && details && (
        <div className="mt-1.5 flex items-center gap-2 text-xs text-gray-400 flex-wrap">
          {isSeasonScoped && isSeasonView && earnedThisSeason && (
            <span className="bg-green-100 text-green-700 px-1.5 rounded-full font-semibold">
              ✓ this season
            </span>
          )}
          {details.count > 1 && (
            <span className="bg-amber-100 text-amber-700 px-1.5 rounded-full font-semibold">
              ×{details.count}
            </span>
          )}
          {/* Earned-season badge(s) (spec R4): which scope/season each earn is from */}
          {(details.earned_season_ids ?? '').split(',').filter(Boolean).map(id => {
            const seasonId = parseInt(id, 10);
            const name = seasonsById.get(seasonId) ?? `Season ${seasonId}`;
            return (
              <span key={id} className="bg-blue-100 text-blue-700 px-1.5 rounded-full font-medium">
                {name}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AchievementChecklist({ allAchievements, unlockedIds, unlockedDetails, seasonUnlockedCount = 0, milestoneProgress }: AchievementChecklistProps) {
  const { seasons, seasonView } = useSelectedGame();
  const seasonsById = new Map(seasons.map(s => [s.id as number, s.name]));
  const isSeasonView = seasonView !== 'alltime';
  // Group achievements by category for visual separation
  const categories = ['milestone', 'ranking', 'streak', 'special', 'time_based'] as const;
  const categoryLabels: Record<string, string> = {
    milestone: '🏅 Milestones',
    ranking: '🏆 Ranking',
    streak: '🎢 Streaks',
    special: '⚡ Special',
    time_based: '🕐 Time Based',
  };

  /** Milestones split by earn-ledger so all-time career goals and re-earnable
   *  season goals read as separate sections. */
  const milestoneSubsections = [
    {
      label: '🏅 Milestones — all-time career',
      items: allAchievements.filter(a => a.category === 'milestone' && a.scope !== 'season'),
    },
    {
      label: '🎖️ Milestones — season goals',
      items: allAchievements.filter(a => a.category === 'milestone' && a.scope === 'season'),
    },
  ];

  return (
    <div className="px-6 py-4 border-t border-gray-100 bg-gray-50/30">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-lg">📋</span>
        <span className="text-sm font-semibold text-gray-700 uppercase tracking-wide">All Achievements</span>
        <span className="text-xs text-gray-400 ml-1">
          {unlockedIds.size} earned across all seasons
        </span>
        {seasonUnlockedCount > 0 && isSeasonView && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">
            {seasonUnlockedCount} {seasonView === 'current' ? 'this season' : `earned in ${seasons.find(s => s.id === seasonView)?.name ?? 'the selected season'}`}
          </span>
        )}
      </div>

      {milestoneSubsections.map(({ label, items }) => {
        if (items.length === 0) return null;

        return (
          <div key={label} className="mb-4">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
              {label}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {items.map((achievement) => {
                const isUnlocked = unlockedIds.has(achievement.id);
                const details = unlockedDetails.get(achievement.id);

                return (
                  <AchievementCard
                    key={achievement.id}
                    achievement={achievement}
                    isUnlocked={isUnlocked}
                    details={details}
                    seasonsById={seasonsById}
                    progress={milestoneProgress?.[achievement.name]}
                    isSeasonView={isSeasonView}
                  />
                );
              })}
            </div>
          </div>
        );
      })}

      {categories.map((cat) => {
        if (cat === 'milestone') return null; // handled by the subsections above
        const catAchievements = allAchievements.filter(a => a.category === cat);
        if (catAchievements.length === 0) return null;

        return (
          <div key={cat} className="mb-4 last:mb-0">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
              {categoryLabels[cat] || cat}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {catAchievements.map((achievement) => {
                const isUnlocked = unlockedIds.has(achievement.id);
                const details = unlockedDetails.get(achievement.id);

                return (
                  <AchievementCard
                    key={achievement.id}
                    achievement={achievement}
                    isUnlocked={isUnlocked}
                    details={details}
                    seasonsById={seasonsById}
                    progress={milestoneProgress?.[achievement.name]}
                    isSeasonView={isSeasonView}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}