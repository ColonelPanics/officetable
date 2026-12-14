import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "../components/Providers";
import { Nav } from "../components/Nav";

export const metadata: Metadata = {
  title: "Office Games Tracker",
  description: "Track office game results and rankings",
};

// Fonts load via plain <link> to Google Fonts (DM Sans + Oswald). next/font
// went through Turbopack's font pipeline, which kept failing to resolve its
// internal chunks in dev — plain links are robust and set the same CSS vars
// in globals.css.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Oswald:wght@500;600;700&family=Geist+Mono:wght@400;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full app-shell">
        {/* Apply the saved color mode before first paint to avoid a flash.
            The redesign's default look is dark; 'light' is a first-class mode. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              // saved mode wins; nothing saved (or 'system') follows the OS; no OS match → dark (redesign default)
              "(function(){var m=null;try{m=localStorage.getItem('colorMode')}catch(e){}" +
              "if(!m||m==='')m='dark';" +
              "var os=window.matchMedia('(prefers-color-scheme: dark)').matches;" +
              "var d=m==='dark'||(m==='system'&&os);" +
              "if(d)document.documentElement.classList.add('dark')})();",
          }}
        />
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
