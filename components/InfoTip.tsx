'use client';

import { useEffect, useRef, useState, ReactNode } from 'react';

/**
 * Small inline info toggle: clutter-free by default, click the ⓘ button to
 * reveal an explanation bubble. Closes on outside click or Escape.
 */
export function InfoTip({
  children,
  label = 'What does this mean?',
  align = 'left',
}: {
  children: ReactNode;
  label?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={(e) => {
          // Stop the tooltip toggling a parent <Link> (market cards wrap the
          // button) from navigating mid-click.
          e.preventDefault();
          e.stopPropagation();
          setOpen(o => !o);
        }}
        className="w-4 h-4 inline-grid place-items-center rounded-full text-[9px] font-bold text-gray-400 border border-gray-500 hover:text-gray-200 hover:border-gray-400 transition-colors align-middle"
      >
        i
      </button>
      {open && (
        <span
          role="tooltip"
          className={`absolute bottom-[calc(100%+8px)] z-50 w-64 p-3 rounded border border-[var(--line)] bg-[var(--menu)] text-xs leading-relaxed text-[color:var(--ink)] font-normal tracking-normal shadow-[0_12px_30px_#000a] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
