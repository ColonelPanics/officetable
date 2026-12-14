import Link from "next/link";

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

function formatDateTime(dateStr: string) {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatRatingChange(before: number, after: number) {
  const diff = after - before;
  const sign = diff >= 0 ? "+" : "";
  return `${sign}${diff.toFixed(3)}`;
}

/** Redesign match rows: W/L chip, opponent, score, Elo swing. */
export function RecentMatches({ matches, limit = 5 }: { matches: RecentMatch[]; limit?: number }) {
  if (matches.length === 0) return null;

  return (
    <div>
      {matches.slice(0, limit).map((match) => {
        const resultChip =
          match.result === "win" ? "match-win"
          : match.result === "loss" ? "match-loss"
          : "match-draw";
        const label = match.result === "win" ? "W" : match.result === "loss" ? "L" : "D";
        const eloChange = match.elo_after - match.elo_before;
        const opponentNames = match.opponents.map(o => o.player_name).join(", ");

        return (
          <Link
            key={match.id}
            href={`/matches/${match.id}`}
            className="profile-match py-2.5 hover:bg-[#1a202a] transition-colors px-2 -mx-2"
          >
            <span className={resultChip}>{label}</span>
            <div>
              <b>
                {match.teammates.length > 0 && <>with {match.teammates.join(", ")} vs </>}
                {opponentNames}
              </b>
              <small>
                {formatDateTime(match.played_at)}
                {match.notes ? ` · “${match.notes}”` : ""}
              </small>
            </div>
            <strong>
              {match.score}<span className="text-gray-400">–</span>{match.opponent_score}
            </strong>
            <em className={eloChange >= 0 ? "up" : "down"}>
              {formatRatingChange(match.elo_before, match.elo_after)}
            </em>
          </Link>
        );
      })}
    </div>
  );
}
