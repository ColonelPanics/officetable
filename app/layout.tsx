import type { Metadata } from "next";
import { DM_Sans, Geist_Mono, Oswald } from "next/font/google";
import "./globals.css";
import { Providers } from "../components/Providers";
import { Nav } from "../components/Nav";

const dmSans = DM_Sans({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const oswald = Oswald({
  variable: "--font-oswald",
  weight: ["500", "600", "700"],
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Office Games Tracker",
  description: "Track office game results and rankings",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${dmSans.variable} ${oswald.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full app-shell">
        {/* The redesigned UI is dark-only — the class is set server-side so
            there is no flash, and no color-mode toggle exists to fight it. */}
        <Providers>
          <Nav />
          <main className="flex-1 pagemain bg-background">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 lg:px-10">{children}</div>
          </main>
        </Providers>
      </body>
    </html>
  );
}