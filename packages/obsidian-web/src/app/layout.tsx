import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import '@zakisheriff/liquid-glass/styles.css';
import './globals.css';

const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
  display: 'swap'
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-reel-captions',
  display: 'swap'
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap'
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.REEL_PUBLIC_URL || 'http://localhost:3000'),
  title: {
    default: 'Reel',
    template: '%s · Reel'
  },
  applicationName: 'Reel',
  description: 'Reel — Cinema, series, and music streaming frontend for your self-hosted Jellyfin media library.',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }
    ]
  },
  appleWebApp: {
    capable: true,
    title: 'Reel',
    statusBarStyle: 'black-translucent'
  },
  openGraph: {
    title: 'Reel',
    siteName: 'Reel',
    description: 'Cinema, series, and music streaming for your self-hosted Jellyfin media library.',
    type: 'website',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Reel — Movies, Series & Music for Jellyfin'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Reel',
    description: 'Cinema, series, and music streaming for your self-hosted Jellyfin media library.',
    images: ['/og-image.png']
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#08090B'
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} dark antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-dvh bg-canvas font-sans text-text-primary"
      >
        <a
          href="#obsidian-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
