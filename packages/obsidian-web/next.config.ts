import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
];

const nextConfig: NextConfig = {
  distDir: process.env.REEL_DIST_DIR || process.env.OBSIDIAN_DIST_DIR || '.next',
  output: 'standalone',
  compress: true,
  poweredByHeader: false,
  serverExternalPackages: ['node:sqlite'],
  reactStrictMode: true,
  devIndicators: false,
  allowedDevOrigins: [
    '127.0.0.1',
    ...(process.env.REEL_ALLOWED_DEV_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? [])
  ],
  experimental: {
    optimizePackageImports: ['lucide-react', 'radix-ui', 'motion', '@tanstack/react-query'],
    staleTimes: {
      dynamic: 60,
      static: 300
    }
  },
  images: {
    unoptimized: true
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' }
        ]
      },
      {
        source: '/:asset(icon-192\\.png|icon-512\\.png|icon-maskable-512\\.png|apple-touch-icon\\.png|favicon\\.svg|reel-logo\\.svg|reel-logo-light\\.svg|og-image\\.png)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }
        ]
      }
    ];
  }
};

export default nextConfig;
