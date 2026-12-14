'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useGames } from '../lib/contexts/GameContext';
import { isScopedSeasonPath } from '../lib/contexts/GameContext';
import { useTheme, type ColorMode } from '../lib/contexts/ThemeContext';
import { LiveChip } from './LiveChip';
import { Icon, type IconName } from './icons';

function formatGameName(name: string): string {
  return name
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Sidebar surfaces. Live chip and Record Match live in the topbar.
const TABS: Array<[string, IconName, string]> = [
  ['/', 'trophy', 'Leaderboard'],
  ['/matches', 'match', 'Matches'],
  ['/gambling', 'book', 'The bookie'],
  ['/players', 'users', 'Players'],
  ['/ladder-history', 'chart', 'Time Machine'],
];

const SEASON_LABEL: Record<string, string> = { alltime: 'All Time' };

function isActive(pathname: string | null, href: string): boolean {
  return href === '/gambling'
    ? (pathname?.startsWith('/gambling') ?? false)
    : href === '/'
      ? pathname === '/'
      : pathname?.startsWith(href) ?? false;
}

function crumbFor(pathname: string | null): string {
  if (!pathname) return 'Home';
  const hit = TABS.find(([href]) => (href === '/' ? pathname === '/' : pathname.startsWith(href)));
  if (hit) return hit[2];
  if (pathname.startsWith('/matches/live')) return 'Live match';
  if (pathname.startsWith('/matches')) return 'Matches';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'Home';
}

export function Nav() {
  const {
    selectedGame, selectedGameId, games, setSelectedGameId, isLoading,
    seasons, currentSeasonId, seasonView, setSeasonView,
  } = useGames();
  const [showGameMenu, setShowGameMenu] = useState(false);
  const [showSeasonMenu, setShowSeasonMenu] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { settings, colorMode, setColorMode } = useTheme();
  // Casino is not a game — exactly one of {game, casino} is highlighted at a time.
  const onCasino = pathname?.startsWith('/gambling') ?? false;
  // Pages where season scope actually changes the data on screen
  const seasonScopedHere = pathname !== null && isScopedSeasonPath(pathname);

  useEffect(() => { setMounted(true); }, []);

  // Light / dark / system — the redesign's dark look is the default
  const nextMode: Record<ColorMode, ColorMode> = { dark: 'light', light: 'system', system: 'dark' };
  const modeIcon: Record<ColorMode, IconName> = { dark: 'moon', light: 'sun', system: 'monitor' };
  const modeLabel: Record<ColorMode, string> = { dark: 'Dark theme', light: 'Light theme', system: 'System theme' };
  const currentMode: ColorMode = mounted ? colorMode : 'dark';

  const closeMenus = () => { setShowGameMenu(false); setShowSeasonMenu(false); };

  // Season dropdown options: current season + all past seasons + All-time
  const seasonOptions = seasons.filter(s => currentSeasonId === null || s.id !== currentSeasonId);
  const currentSeason = seasons.find(s => s.id === currentSeasonId);
  const seasonLabel = !mounted || (currentSeasonId !== null && seasonView !== 'alltime' && typeof seasonView !== 'number')
    ? (currentSeason?.name ?? 'Season')
    : seasonView === 'alltime'
      ? SEASON_LABEL.alltime
      : typeof seasonView === 'number'
        ? seasons.find(s => s.id === seasonView)?.name ?? 'Season'
        : currentSeason?.name ?? 'Season';

  const pickSeason = (view: typeof seasonView) => {
    setShowSeasonMenu(false);
    setSeasonView(view);
  };

  const chevron = (open: boolean) => (
    <svg
      className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
      fill="none" stroke="currentColor" viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );

  const gameBall = (imgUrl?: string | null) => (
    imgUrl
      ? <span className="game-ball"><img src={imgUrl} alt="" /></span>
      : <span className="game-ball">⚽</span>
  );

  const gameSelect = (
    <div className="game-select-wrap">
      <span className="side-label">Current game</span>
      <button
        className="game-select"
        onClick={() => { setShowGameMenu(!showGameMenu); setShowSeasonMenu(false); }}
        aria-expanded={showGameMenu}
      >
        {isLoading ? (
          <span className="game-ball animate-pulse" />
        ) : (
          <>
            {gameBall(selectedGame?.image_url)}
            <span className="game-name">{selectedGame ? formatGameName(selectedGame.name) : 'Select game'}</span>
            {chevron(showGameMenu)}
          </>
        )}
      </button>
      {showGameMenu && (
        <div className="game-menu">
          {games.map((game) => (
            <button
              key={game.id}
              className={game.id === selectedGameId ? 'on' : ''}
              onClick={() => {
                setSelectedGameId(game.id);
                closeMenus();
                // The casino ignores scope — picking a game there returns to
                // the leaderboard, where the new game scope is visible.
                if (onCasino) router.push('/');
              }}
            >
              {formatGameName(game.name)}
              {game.id === selectedGameId && <span>✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const seasonSelect = (
    <div className="game-select-wrap mt-3">
      <span className="side-label">Season</span>
      <button
        className="game-select"
        onClick={() => { setShowSeasonMenu(!showSeasonMenu); setShowGameMenu(false); }}
        aria-expanded={showSeasonMenu}
        title={seasonScopedHere
          ? 'Scope: season (current / past / all-time)'
          : 'Season scope has no effect on this page — the picked scope applies on the leaderboard, player profiles and match history'}
      >
        <span className="game-ball">🗓️</span>
        <span className="game-name">
          {!seasonScopedHere && <small>no effect here</small>}
          {seasonLabel}
        </span>
        {chevron(showSeasonMenu)}
      </button>
      {showSeasonMenu && (
        <div className="game-menu">
          {currentSeason && (
            <button
              className={seasonView !== 'alltime' && typeof seasonView !== 'number' ? 'on' : ''}
              onClick={() => pickSeason('current')}
            >
              {currentSeason.name}<span className="text-[10px] normal-case text-gray-400">current</span>
            </button>
          )}
          {seasonOptions.map(s => (
            <button
              key={s.id}
              className={seasonView === s.id ? 'on' : ''}
              onClick={() => pickSeason(s.id)}
            >
              {s.name}
              {seasonView === s.id && <span>✓</span>}
            </button>
          ))}
          <button
            className={seasonView === 'alltime' ? 'on' : ''}
            onClick={() => pickSeason('alltime')}
          >
            🏆 All-time
            {seasonView === 'alltime' && <span>✓</span>}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Click-away for either dropdown */}
      {(showGameMenu || showSeasonMenu) && (
        <div className="fixed inset-0 z-10" onClick={closeMenus} aria-hidden />
      )}

      <aside className="sidebar">
        <Link href="/" className="brand">
          {settings.logo_url ? (
            <img src={settings.logo_url} alt="" />
          ) : (
            <span>{(settings.company_name || 'OT').charAt(0).toUpperCase()}</span>
          )}
          <b>{settings.company_name || 'Office Table'}</b>
        </Link>

        {/* Game + season scope survive here, like the redesign's game picker */}
        {gameSelect}
        {seasonSelect}

        <nav>
          {TABS.map(([href, icon, label]) => (
            <Link key={href} href={href} className={isActive(pathname, href) ? 'active' : ''}>
              <Icon name={icon} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>

        <div className="side-bottom">
          <button onClick={() => setColorMode(nextMode[currentMode])} title={modeLabel[currentMode]}>
            <Icon name={modeIcon[currentMode]} />
            <span>{modeLabel[currentMode]}</span>
          </button>
          <Link href="/settings" className={pathname === '/settings' ? 'active' : ''}>
            <Icon name="settings" />
            <span>Settings</span>
          </Link>
        </div>
      </aside>

      <header className="topbar">
        <div className="crumb">
          <span className="crumb-root">{(settings.company_name || 'Office Table').toUpperCase()}</span>
          <Icon name="chevron" size={13} />
          <b>{crumbFor(pathname)}</b>
        </div>
        <div className="top-actions">
          <LiveChip />
          <Link
            href={selectedGameId !== null ? `/matches/new?game=${selectedGameId}` : '/matches/new'}
            className="record"
          >
            <Icon name="plus" size={16} />
            <span className="record-label">Record Match</span>
          </Link>
        </div>
      </header>
    </>
  );
}
