import './global.css';
import type { Metadata } from 'next';
import Script from 'next/script';
import { Schibsted_Grotesk } from 'next/font/google';
import { getAppOrigin } from '../lib/app-origin';

const sans = Schibsted_Grotesk({
  subsets: ['latin'],
  variable: '--font-family-sans',
  display: 'swap',
  adjustFontFallback: true,
  preload: true,
});

const appOrigin = getAppOrigin();

export const metadata: Metadata = {
  metadataBase: new URL(appOrigin),
  title: {
    default: 'docscn',
    template: '%s | docscn',
  },
  description:
    'Open-source platform for hosting, sharing, and collaborating on AI-generated HTML artifacts.',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: appOrigin,
    siteName: 'docscn',
    title: 'docscn',
    description:
      'Open-source platform for hosting, sharing, and collaborating on AI-generated HTML artifacts.',
    images: [
      {
        url: '/cover.jpg',
        width: 1280,
        height: 672,
        alt: 'docscn — publish, review, and revise HTML artifacts',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'docscn',
    description:
      'Open-source platform for hosting, sharing, and collaborating on AI-generated HTML artifacts.',
    images: ['/cover.jpg'],
  },
};

const themeScript = `
(() => {
  try {
    const theme = localStorage.getItem('docscn-theme') || 'system';
    const root = document.documentElement;

    root.classList.remove('light', 'dark');

    if (theme === 'light' || theme === 'dark') {
      root.classList.add(theme);
    }
  } catch {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={sans.variable}
      // Smooth scrolling is for anchors. New pages open at their top at once.
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        <Script id="docscn-theme-init" strategy="beforeInteractive">
          {themeScript}
        </Script>
        {children}
      </body>
    </html>
  );
}
