'use client';

import { ReactNode } from 'react';
import Link from 'next/link';
import { MeProvider } from '@/lib/contexts/MeContext';
import { MeSwitcher } from '@/components/MeSwitcher';

// Layout for the gambling section: identity provider + a slim header with
// the "viewing as" switcher and a back link.

export default function GamblingLayout({ children }: { children: ReactNode }) {
  return (
    <MeProvider>
      <div className="min-h-screen">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4">
          {/* Identity lives in the bookie page hero now; keep the bank login
              switcher pinned to the top-right */}
          <div className="flex items-center justify-end relative">
            <MeSwitcher />
          </div>
        </div>
        {children}
      </div>
    </MeProvider>
  );
}