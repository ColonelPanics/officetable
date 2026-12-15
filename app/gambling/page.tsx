'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMe } from '@/lib/contexts/MeContext';
import { betsClosingSoon, formatBetsCountdown } from '@/lib/betsClock';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { InfoTip } from '@/components/InfoTip';
import { Icon } from '@/components/icons';
import { MoneyChart } from '@/components/MoneyChart';
import type { Challenge, ChallengeSlot } from '@/lib/types';

interface ChallengeWithNames extends Challenge {
  game_name?: string;
  challenger_name?: string;
  opponent_name?: string;
  terms_by_name?: string;
  slots?: ChallengeSlot[];
}

/** Full side names from the gamble's roster; falls back to the first-seat
 *  name columns for legacy shapes without a roster. */
function sideNamesOf(m: {
  red_player_name?: string;
  blue_player_name?: string;
  participants?: { team: number; player_id: number; player_name?: string }[];
}): [string, string] {
  if (m.participants && m.participants.length > 0) {
    const names = (team: number) =>
      m.participants!.filter(p => p.team === team).map(p => p.player_name ?? `Player ${p.player_id}`).join(' & ');
    return [names(0) || m.red_player_name || 'Red', names(1) || m.blue_player_name || 'Blue'];
  }
  return [m.red_player_name ?? 'Red', m.blue_player_name ?? 'Blue'];
}

/** Human summary of a team challenge's seats, e.g. "Stuts & Mark vs BlueB, 1 open seat". */
function teamSeatsLine(c: ChallengeWithNames): string | null {
  const slots = c.slots;
  if (!slots || slots.length < 2) return null;
  const side = (s: 'red' | 'blue') => {
    const mine = slots.filter(x => x.side === s);
    const names = mine.filter(x => x.player_id != null).map(x => x.player_name ?? `Player ${x.player_id}`);
    const open = mine.filter(x => x.player_id == null).length;
    return names.join(' & ') + (open ? `${names.length ? ' & ' : ''}${open} open` : '');
  };
  return `${side('red')} vs ${side('blue')} · ${slots.filter(x => x.side === 'red').length}v${slots.filter(x => x.side === 'blue').length}`;
}

interface GamblerStanding {
  player_id: number;
  name: string;
  avatar_url?: string | null;
  balance: number;
  net: number;
  wagered: number;
  bets_won: number;
  bets_lost: number;
  gambles_played: number;
  retired?: number;
  is_inactive?: boolean;
}

interface Standings {
  house_balance: number;
  house_net: number;
  house_history?: { gamble: number | null; date: string | null; net: number }[];
  players: GamblerStanding[];
}

interface LobbyData {
  me: { player_id: number; balance: number; bank_linked?: boolean } | null;
  house_balance: number;
  my_challenges: ChallengeWithNames[];
  broadcast_challenges: ChallengeWithNames[];
  callouts: ChallengeWithNames[];
  team_challenges: ChallengeWithNames[];
  live_matches: {
    id: number;
    game_name?: string;
    red_player_name?: string;
    blue_player_name?: string;
    participants?: { team: number; player_id: number; player_name?: string }[];
    scheduled_at: string;
    entry_fee: number;
    derived_status: string;
    seconds_to_close: number;
    pool: number;
    payout_line: string;
    special_rules?: string | null;
    top_odds: { redScore: number; blueScore: number; fractional: string }[];
    predicted: string;
  }[];
  settled_matches: {
    id: number;
    game_name?: string;
    red_player_name?: string;
    blue_player_name?: string;
    participants?: { team: number; player_id: number; player_name?: string }[];
    entry_fee: number;
    settled_at?: string;
  }[];
}

const STATUS_BADGE: Record<string, string> = {
  open: 'bg-green-100 text-green-800',
  bets_closed: 'bg-amber-100 text-amber-800',
  awaiting_score: 'bg-amber-100 text-amber-800',
  settled: 'bg-gray-200 text-gray-700',
  cancelled: 'bg-gray-200 text-gray-700',
};

const STATUS_LABEL: Record<string, string> = {
  open: 'OPEN — accepting bets',
  bets_closed: 'Bets closed',
  awaiting_score: 'Bets closed — waiting on score',
  settled: 'Settled',
  cancelled: 'Cancelled',
};

const STATUS_LABEL_CHALLENGE: Record<string, string> = {
  pending: 'Awaiting response',
  countered: 'Countered — waiting on you',
};

const EVENS: Record<string, string> = {
  true_even: 'evens on a draw (5-5)',
  elo_even: "evens on the bookie's line",
};

const evensLabel = (line: string) => EVENS[line] ?? `evens on ${line}`;

export default function GamblingLobby() {
  const { me } = useMe();
  const router = useRouter();
  const [data, setData] = useState<LobbyData | null>(null);
  const [standings, setStandings] = useState<Standings | null>(null);
  const [showRetired, setShowRetired] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  // Selecting the casino's account (clicking the House Pot / Casino P&L card)
  // reveals the house's running P&L line.
  const [showCasinoChart, setShowCasinoChart] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (me) qs.set('player_id', String(me.id));
    const [res, standRes] = await Promise.all([
      fetch(`/api/gambling/lobby?${qs}`),
      fetch('/api/gambling/leaderboard'),
    ]);
    if (res.ok) setData(await res.json());
    if (standRes.ok) setStandings(await standRes.json());
  }, [me?.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load]);

  async function respond(challengeId: number, action: 'accept' | 'decline' | 'cancel') {
    if (!me) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/gambling/challenges/${challengeId}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player_id: me.id, action }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? 'Something went wrong');
        return;
      }
      if (action === 'accept' && body.gambleMatch?.id) {
        router.push(`/gambling/matches/${body.gambleMatch.id}`);
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{error}</div>
      )}

      {/* Redesign bookie hero: headline + balance card (links to the bank) */}
      <section className="bookie-hero">
        <div>
          <span className="eyebrow gold">THE OFFICE BOOKIE</span>
          <h1 className="text-3xl">
            Back your mouth.<br /><em>With moose bucks.</em>
          </h1>
        </div>
        <Link href="/gambling/bank" className="balance">
          <span><Icon name="wallet" size={14} /> {me ? 'YOUR BALANCE' : "THE OFFICE BANK"}</span>
          {me && data?.me && data.me.bank_linked !== false ? (
            <>
              <b>{data.me.balance.toLocaleString()} <small>MB</small></b>
              <span className="balance-cta"><Icon name="chevron" size={13} /> your bank account</span>
            </>
          ) : (
            <>
              <b>{me ? '—' : 'Log in'} <small>{me ? 'MB' : 'to gamble'}</small></b>
              <span className="balance-cta">
                <Icon name="chevron" size={13} />
                {me ? 'sign up at the bank' : 'your bank credentials are the login'}
              </span>
            </>
          )}
        </Link>
      </section>

      <div className="market-grid">
        <div className="space-y-6 min-w-0">
      {/* Live gamble matches — front and centre, right below the bank */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Live gambles</h2>
        {data && data.live_matches.length === 0 ? (
          <p className="text-sm text-gray-500">
            No gambles running
            {(!me || data.me?.bank_linked === false) ? (
              '.'
            ) : (
              <>
                {' '}—{' '}
                <Link href="/gambling/new" className="font-semibold text-primary hover:underline">
                  schedule one here
                </Link>
                .
              </>
            )}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data?.live_matches.map((m) => (
              <Link
                key={m.id}
                href={`/gambling/matches/${m.id}`}
                className="market-card featured block hover:bg-[#171c26] transition-colors"
              >
                <div className="market-top">
                  {(() => {
                    // Minutes on an open window; the last BETS_CLOSING_AFTER_S
                    // seconds flip the badge to BETS CLOSING and the countdown to raw seconds.
                    const closing = m.derived_status === 'open' && betsClosingSoon(m.seconds_to_close);
                    return (
                      <>
                        <span className="live-chip amber"><i /> {closing ? 'BETS CLOSE SOON' : (STATUS_LABEL[m.derived_status] ?? m.derived_status).toUpperCase()}</span>
                        {m.derived_status === 'open' && (
                          <span>Closes in {formatBetsCountdown(m.seconds_to_close)}</span>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div className="market-title">
                  {(() => {
                    const [red, blue] = sideNamesOf(m);
                    return (
                      <>
                        <span className="red">{red}</span>
                        <span className="vs">VS</span>
                        <span className="blue">{blue}</span>
                      </>
                    );
                  })()}
                </div>
                <div className="market-meta">
                  {m.game_name} · {new Date(m.scheduled_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
                    weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
                  })} · {m.pool.toLocaleString()} MB in the pot · {evensLabel(m.payout_line)} · line {m.predicted}
                </div>
                <div className="odds-chips">
                  {m.top_odds.map(o => (
                    <span key={`${o.redScore}-${o.blueScore}`} className="odds-chip">
                      {o.redScore}-{o.blueScore} @{o.fractional}
                    </span>
                  ))}
                </div>
                <div className="market-foot">
                  {m.special_rules && (
                    <span className="flex items-center gap-1.5">📜 Rules <InfoTip align="right">{m.special_rules}</InfoTip></span>
                  )}
                  <span className="flex items-center gap-1.5">Payouts <InfoTip>Entries are split 25% by score and 25% to the winner after a 10% house fee. The bet pot pays 25% to the winner and 25% by score — bet against the crowd to build the pot. Max payout is the two pots (bet pool + house bank) minus 1.</InfoTip></span>
                  <span className="m-open">OPEN BOOK <Icon name="chevron" size={14} /></span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Challenges on me / sent by me */}
      {me && data?.my_challenges && data.my_challenges.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Challenges</h2>
          <div className="space-y-2">
            {data.my_challenges.map((c) => {
              const iSentTerms = c.terms_by === me.id;
              const amChallenger = c.challenger_id === me.id;
              const counterpart = amChallenger ? c.opponent_name : c.challenger_name;
              const seatsLine = teamSeatsLine(c);
              return (
                <div key={c.id} className="rounded-xl border border-gray-200 bg-card p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-gray-900">
                      {seatsLine
                        ? (amChallenger ? 'You issued a team challenge' : "Team challenge you're seated in")
                        : c.broadcast
                        ? (amChallenger ? 'You broadcast a challenge (no opponent yet)' : 'Broadcast challenge')
                        : `${amChallenger ? 'You' : counterpart} challenged ${amChallenger ? counterpart : 'you'}`} · {c.game_name}
                    </div>
                    {seatsLine && <div className="text-xs font-medium text-gray-700">⚔️ {seatsLine}</div>}
                    <div className="text-xs text-gray-500">
                      {c.entry_fee} moose bucks each · red:{' '}
                      <span className="font-medium text-red-600 font-semibold">
                        {c.red_player_id == null ? 'first to accept' : c.red_player_id === c.challenger_id ? c.challenger_name : c.opponent_name}
                      </span>{' '}
                      · {evensLabel(c.payout_line)} · at {new Date(c.scheduled_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
                        weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
                      })} · {STATUS_LABEL_CHALLENGE[c.status] ?? c.status} (terms by {c.terms_by_name})
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/gambling/challenges/${c.id}`}
                      className="text-sm px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
                    >
                      Details
                    </Link>
                    {!iSentTerms ? (
                      seatsLine ? (
                        <Link
                          href={`/gambling/challenges/${c.id}`}
                          className="text-sm px-3 py-1.5 rounded-lg border border-green-300 bg-green-50 text-green-700 font-semibold hover:bg-green-100"
                        >
                          Open to respond
                        </Link>
                      ) : (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => respond(c.id, 'accept')}
                            className="text-sm font-semibold bg-green-600 text-white px-3 py-1.5 rounded-lg hover:bg-green-700 disabled:opacity-50"
                          >
                            Accept {c.entry_fee}
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => respond(c.id, 'decline')}
                            className="text-sm px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </>
                      )
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() => respond(c.id, 'cancel')}
                        className="text-sm px-3 py-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Cancel terms
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Broadcast challenges: open to anyone */}
      {data?.broadcast_challenges && data.broadcast_challenges.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Broadcast challenges — first to accept</h2>
          <div className="space-y-2">
            {data.broadcast_challenges.map((c) => (
              <div key={c.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    {c.challenger_name} challenged · nobody yet (first to accept) · {c.game_name}
                  </div>
                  <div className="text-xs text-gray-500">
                    {c.entry_fee} moose bucks each · {c.challenger_side === 'red' ? (
                      <><span className="font-medium text-red-600 font-semibold">they play red</span>, you'd be blue</>
                    ) : (
                      <><span className="font-medium text-blue-600 font-semibold">they play blue</span>, you'd be red</>
                    )}{' '}
                    · {evensLabel(c.payout_line)} · at {new Date(c.scheduled_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
                      weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
                    })}
                  </div>
                  {c.special_rules && (
                    <div className="text-xs text-amber-700 italic mt-0.5">📜 {c.special_rules}</div>
                  )}
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/gambling/challenges/${c.id}`}
                    className="text-sm px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
                  >
                    Details
                  </Link>
                  {me ? (
                    <button
                      disabled={busy}
                      onClick={() => respond(c.id, 'accept')}
                      className="text-sm font-semibold bg-green-600 text-white px-3 py-1.5 rounded-lg hover:bg-green-700 disabled:opacity-50"
                    >
                      Accept {c.entry_fee}
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Team challenges with open broadcast seats — claim a seat */}
      {data?.team_challenges && data.team_challenges.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Team gambles — open seats to claim</h2>
          <div className="space-y-2">
            {data.team_challenges.map((c) => {
              const seatsLine = teamSeatsLine(c);
              const openCount = c.slots?.filter(s => s.player_id == null).length ?? 0;
              return (
                <div key={c.id} className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-gray-900">
                      <span className="text-blue-600">⚔️ {c.challenger_name}</span> is filling a team gamble · {c.game_name}
                    </div>
                    <div className="text-xs text-gray-500">
                      {seatsLine} · {c.entry_fee} moose bucks each · {openCount} open seat{openCount === 1 ? '' : 's'} ·{' '}
                      at {new Date(c.scheduled_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
                        weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
                      })}
                    </div>
                    {c.special_rules && (
                      <div className="text-xs text-amber-700 italic mt-0.5">📜 {c.special_rules}</div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/gambling/challenges/${c.id}`}
                      className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-primary text-white hover:bg-primary-hover"
                    >
                      Claim a seat
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Public callouts: direct challenges left unanswered are the point of
          a callout — visible to everyone. Only the named opponent can accept
          (they get the buttons in the Challenges section above). */}
      {data?.callouts && data.callouts.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Callouts — publicly challenged</h2>
          <div className="space-y-2">
            {data.callouts.map((c) => (
              <div key={c.id} className="rounded-xl border border-red-100 bg-red-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    <span className="text-red-600">📣 {c.challenger_name}</span> called out{' '}
                    <span className="font-bold">{c.opponent_name}</span> · {c.game_name}
                  </div>
                  <div className="text-xs text-gray-500">
                    {c.entry_fee} moose bucks each · {c.challenger_side === 'red' ? (
                      <><span className="font-medium text-red-600 font-semibold">they play red</span>, {c.opponent_name} would be blue</>
                    ) : (
                      <><span className="font-medium text-blue-600 font-semibold">they play blue</span>, {c.opponent_name} would be red</>
                    )}{' '}
                    · {evensLabel(c.payout_line)} · at {new Date(c.scheduled_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
                      weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
                    })} · {STATUS_LABEL_CHALLENGE[c.status] ?? c.status}
                  </div>
                  {c.special_rules && (
                    <div className="text-xs text-amber-700 italic mt-0.5">📜 {c.special_rules}</div>
                  )}
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/gambling/challenges/${c.id}`}
                    className="text-sm px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
                  >
                    Details
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

        </div>

        <aside>
          {me && data?.me?.bank_linked !== false ? (
            <Link href="/gambling/new" className="challenge-card">
              <span><Icon name="plus" /></span>
              <div>
                <small>FEELING BRAVE?</small>
                <b>Issue a challenge</b>
              </div>
              <Icon name="chevron" />
            </Link>
          ) : (
            <Link href="/gambling/bank" className="challenge-card opacity-70">
              <span>🔒</span>
              <div>
                <small>{me ? 'LINK YOUR BANK FIRST' : 'LOG IN TO CHALLENGE'}</small>
                <b>Call someone out</b>
              </div>
              <Icon name="chevron" />
            </Link>
          )}

          {/* Sharpest punters — top three by net, always visible once people play */}
          {standings && standings.players.length > 0 && (
            <div className="board-panel">
              <div className="board-head" style={{ minHeight: 0 }}>
                <div>
                  <span className="eyebrow gold">FORM TABLE</span>
                  <h3>Sharpest punters</h3>
                </div>
                <Icon name="chart" />
              </div>
              <div className="px-5 py-1">
                {standings.players
                  .filter(p => (p.retired ? showRetired : true) && (p.is_inactive ? showInactive : true))
                  .slice()
                  .sort((a, b) => b.net - a.net)
                  .slice(0, 3)
                  .map((p, i) => (
                    <Link key={p.player_id} href={`/players/${p.player_id}`} className="punter">
                      <span>{i + 1}</span>
                      <PlayerAvatar name={p.name} avatarUrl={p.avatar_url} size={26} />
                      <b>{p.name}</b>
                      <strong className={p.net < 0 ? 'neg' : ''}>
                        {p.net > 0 ? '+' : ''}{p.net.toLocaleString()} MB
                      </strong>
                    </Link>
                  ))}
              </div>
            </div>
          )}

          {!me && (
            <div className="rounded-lg border border-[var(--gold-line)] bg-[var(--gold-card)] text-[var(--amber-strip-fg)] px-4 py-3 text-sm">
              🔐 <b>Log in</b> with your bank username + password to bet and challenge, and
              see your balance. No account yet? Register one on{' '}
              <Link href="/gambling/bank" className="font-semibold underline hover:no-underline">the bank page</Link>.
            </div>
          )}
        </aside>
      </div>

      {/* Gambler standings — same look as the office game leaderboards.
          Always visible (even before anyone registers): unlinked watchers
          still see the leaderboard, the casino P&L and the pot stats. */}
      {standings && (
        <section>
          <div className="flex items-center justify-between mb-8">
            <h1 className="text-3xl font-bold">🎲 Gambling Leaderboard</h1>
            <span className="text-sm text-gray-500">
              the casino is{' '}
              <b className={standings.house_net >= 0 ? 'text-green-700' : 'text-red-700'}>
                {standings.house_net >= 0 ? '+' : ''}{standings.house_net.toLocaleString()}
              </b>{' '}
              moose bucks
            </span>
          </div>

          {/* Stat cards */}
          <div className="stat-row mb-8">
            <button
              type="button"
              onClick={() => setShowCasinoChart(s => !s)}
              title="Click to see the casino's P&L over time"
              aria-pressed={showCasinoChart}
              className={`stat-card text-left cursor-pointer ${showCasinoChart ? 'ring-2 ring-[var(--gold)]' : ''}`}
            >
              <small>🏦 HOUSE POT</small>
              <b>{standings.house_balance.toLocaleString()}</b>
            </button>
            <button
              type="button"
              onClick={() => setShowCasinoChart(s => !s)}
              title="Click to see the casino's P&L over time"
              aria-pressed={showCasinoChart}
              className={`stat-card text-left cursor-pointer ${showCasinoChart ? 'ring-2 ring-[var(--gold)]' : ''}`}
            >
              <small>🎩 CASINO P&amp;L</small>
              <b className={standings.house_net >= 0 ? 'up' : 'down'}>
                {standings.house_net >= 0 ? '+' : ''}{standings.house_net.toLocaleString()}
              </b>
            </button>
            <div className="stat-card">
              <small>🪙 IN PLAY</small>
              <b>{data ? data.live_matches.reduce((s, m) => s + m.pool, 0).toLocaleString() : '—'}</b>
              <span>{data ? data.live_matches.length : 0} live gamble{data && data.live_matches.length === 1 ? '' : 's'}</span>
            </div>
            <div className="stat-card">
              <small>⚔️ CHALLENGES</small>
              <b>{data ? (data.my_challenges.length + data.broadcast_challenges.length + data.team_challenges.length) : '—'}</b>
              <span>open including broadcasts</span>
            </div>
          </div>

          {/* Selecting the casino's account (House Pot / Casino P&L card click)
              reveals its running ledger line right under the cards */}
          {showCasinoChart && (
            <div className="mb-8 bg-card rounded-xl border border-gray-100 px-6 py-4">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-lg">📈</span>
                <span className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Casino P&amp;L over time</span>
                <span className="text-xs text-gray-400">— one point per official gamble, from a net of 0</span>
              </div>
              {standings.house_history && standings.house_history.length > 0 ? (
                <MoneyChart points={standings.house_history} gradientId="houseNetGradient" />
              ) : (
                <p className="text-sm text-gray-500">
                  No official gambles yet — the line starts with the first one.
                </p>
              )}
            </div>
          )}

          {/* Retired / inactive toggles, same as the office leaderboards */}
          <div className="mb-4 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={showRetired}
                onChange={(e) => setShowRetired(e.target.checked)}
                className="rounded border-border text-primary focus:ring-primary"
              />
              Show retired players
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="rounded border-border text-primary focus:ring-primary"
              />
              Show inactive players
            </label>
          </div>

          {/* Ranked table */}
          <div className="board-panel">
            <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="bg-[var(--surface)] border-b border-[var(--line)]">
                  {['Rank', 'Player', 'Net', 'Staked', 'Gambles / Bets', 'Balance'].map(heading => (
                    <th
                      key={heading}
                      className="px-6 py-3.5 text-left text-[9px] font-bold uppercase tracking-[0.13em] text-gray-500"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {standings.players
                  .filter(p => (p.retired ? showRetired : true) && (p.is_inactive ? showInactive : true))
                  .map((p, index) => {
                  const rank = index + 1;
                  const betGames = p.bets_won + p.bets_lost;
                  const betRate = betGames > 0 ? ((p.bets_won / betGames) * 100).toFixed(0) : '0';
                  const rankBadge = rank === 1 ? <span className="text-2xl">🥇</span>
                    : rank === 2 ? <span className="text-2xl">🥈</span>
                    : rank === 3 ? <span className="text-2xl">🥉</span>
                    : <span className="text-sm font-bold text-gray-400">#{rank}</span>;
                  const rowBg = rank === 1 ? 'bg-gradient-to-r from-amber-50 to-yellow-50'
                    : rank === 2 ? 'bg-gradient-to-r from-slate-50 to-gray-50'
                    : rank === 3 ? 'bg-gradient-to-r from-orange-50 to-amber-50'
                    : p.retired ? 'bg-gray-50' : 'bg-card';
                  return (
                    <tr key={p.player_id} className={`${rowBg} hover:brightness-95 transition-all duration-150`}>
                      <td className="px-6 py-4 whitespace-nowrap">{rankBadge}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Link
                          href={`/players/${p.player_id}`}
                          className="group flex items-center gap-3"
                        >
                          <PlayerAvatar
                            name={p.name}
                            avatarUrl={p.avatar_url}
                            size={40}
                            ringClass="shadow-md"
                            fallbackClassName={
                              rank === 1 ? 'bg-gradient-to-br from-amber-400 to-yellow-500 text-white'
                              : rank === 2 ? 'bg-gradient-to-br from-slate-300 to-slate-400 text-white'
                              : rank === 3 ? 'bg-gradient-to-br from-orange-400 to-amber-500 text-white'
                              : 'bg-gray-200 text-gray-600'
                            }
                          />
                          <span className={`font-semibold text-gray-900 group-hover:text-primary transition-colors ${p.retired ? 'line-through' : ''}`}>
                            {p.name}
                          </span>
                          {!!p.retired && (
                            <span className="ml-2 text-xs bg-gray-200 text-gray-500 px-2 py-0.5 rounded-full">Retired</span>
                          )}
                          {!p.retired && p.is_inactive && (
                            <span className="ml-2 text-xs bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full">Inactive</span>
                          )}
                        </Link>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`text-lg font-bold ${p.net > 0 ? 'text-green-600' : p.net < 0 ? 'text-red-500' : 'text-gray-400'}`}>
                          {p.net > 0 ? '+' : ''}{p.net.toLocaleString()}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 tabular-nums">
                        {p.wagered.toLocaleString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-sm">
                          <span className="text-gray-500">{p.gambles_played} played</span>
                          <span className="text-gray-300">·</span>
                          <span className="text-green-600 font-semibold">{p.bets_won}</span>
                          <span className="text-gray-300">/</span>
                          <span className="text-red-500 font-semibold">{p.bets_lost}</span>
                          {betGames > 0 && <span className="text-xs text-gray-400">({betRate}%)</span>}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="text-lg font-bold text-gray-900 tabular-nums">{p.balance.toLocaleString()}</span>
                      </td>
                    </tr>
                  );
                })}
                {standings.players.filter(p => (p.retired ? showRetired : true) && (p.is_inactive ? showInactive : true)).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center">
                      {standings.players.length === 0 && data?.me?.bank_linked === false ? (
                        <p className="text-sm text-gray-500">
                          Nobody is listed yet — the table fills up once players{' '}
                          <Link href="/gambling/bank" className="font-semibold text-primary hover:underline">
                            sign up at the bank
                          </Link>.
                          You can still watch every gamble and bet on them regardless.
                        </p>
                      ) : (
                        <p className="text-sm text-gray-400">
                          No players match the current filters.
                        </p>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </div>
        </section>
      )}

      {/* Settled */}
      {data && data.settled_matches.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Recently settled</h2>
          <div className="space-y-1">
            {data.settled_matches.map(m => (
              <Link
                key={m.id}
                href={`/gambling/matches/${m.id}`}
                className="flex items-center justify-between rounded-lg border border-gray-100 bg-card px-4 py-2 text-sm hover:bg-gray-50"
              >
                <span>
                  {(() => {
                    const [red, blue] = sideNamesOf(m);
                    return (
                      <>
                        <span className="font-medium text-gray-800">{red}</span>
                        <span className="text-gray-400"> vs </span>
                        <span className="font-medium text-gray-800">{blue}</span>
                      </>
                    );
                  })()}
                  <span className="text-gray-500"> · {m.game_name} · entry {m.entry_fee}</span>
                </span>
                <span className="text-xs text-gray-400">
                  {m.settled_at?.replace('T', ' ').substring(0, 16)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}