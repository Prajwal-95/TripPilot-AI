import type { Metadata } from 'next';
import { LocaleProvider } from '@/context/locale-context';
import { AuthProvider } from '@/context/auth-context';
import { ThemeProvider } from '@/context/theme-context';
import { RouteProgress } from '@/components/layout/route-progress';
import './globals.css';

export const metadata: Metadata = {
  title: 'Travel Marga — Collaborative Travel Super-App',
  description: 'Intelligent itinerary planning, real-time collaboration, live transit intelligence, and smart group settlements.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before paint so there is no flash of the
            wrong canvas. The provider keeps this class in sync afterwards. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('travel-marga-theme');var d=t==='dark';document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){}})();`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="h-full overflow-y-auto selection:bg-terracotta-100 selection:text-forest-600 no-overflow-x">
        {/* Top route-progress bar: paints on every internal navigation so page
            switches never feel like a blank jump. Always mounted (no layout
            shift); translates off-screen when idle. */}
        <RouteProgress />
        <ThemeProvider>
          <LocaleProvider>
            <AuthProvider>{children}</AuthProvider>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}


