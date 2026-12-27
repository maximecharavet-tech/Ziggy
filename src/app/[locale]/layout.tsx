import { ReactNode } from 'react';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import localFont from 'next/font/local';
import { notFound } from 'next/navigation';
import { locales, rtlLocales } from '@/i18n/config';
import type { Locale } from '@/i18n/config';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { BackToTop } from '@/components/ui/BackToTop';
import { CookieConsent } from '@/components/ui/CookieConsent';
import { ScrollProgress } from '@/components/ui/ScrollProgress';
import { MotionProvider } from '@/components/ui/MotionProvider';
import { ServiceWorker } from '@/components/ui/ServiceWorker';
import { RewardCeremony } from '@/components/rewards/RewardCeremony';
import { ZiggyIntro } from '@/components/ziggy/ZiggyIntro';
import { BreakReminder } from '@/components/wellbeing/BreakReminder';
import { SITE_URL } from '@/lib/site-url';
import { SHELL_BOOT_SCRIPT } from '@/lib/app-shell';
import { AppShellProvider } from '@/components/app/AppShellProvider';
import { AppTabBar } from '@/components/app/AppTabBar';
import { TvTopBar } from '@/components/tv/TvTopBar';
import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { robotsFor } from '@/lib/seo';
import { ageRange } from '@/lib/ages';
import '../globals.css';

const geist = localFont({
  src: [
    { path: '../fonts/GeistVF.woff2', style: 'normal' },
  ],
  variable: '--font-sans',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
});

const fredoka = localFont({
  src: [
    { path: '../fonts/Fredoka-Latin.woff2', weight: '300 700', style: 'normal' },
    { path: '../fonts/Fredoka-LatinExt.woff2', weight: '300 700', style: 'normal' },
  ],
  variable: '--font-fredoka',
  display: 'swap',
});

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'metadata' });

  return {
    title: t('title'),
    description: t('description'),
    // The .ico is for older Safari and for robots, which do not read the drawing (.svg).
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '48x48' },
        { url: '/favicon.svg', type: 'image/svg+xml' },
      ],
      apple: '/icons/apple-touch-icon.png',
    },
    metadataBase: new URL(SITE_URL),
    openGraph: {
      title: t('title'),
      description: t('description'),
      siteName: 'Ziggy',
      locale,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: t('title'),
      description: t('description'),
    },
    robots: robotsFor(locale),
  };
}

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();
  const dir = rtlLocales.includes(locale as Locale) ? 'rtl' : 'ltr';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Ziggy',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Web',
    description: `AI-powered learning companion for kids aged ${ageRange()}`,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'EUR',
    },
    audience: {
      '@type': 'EducationalAudience',
      educationalRole: 'student',
    },
    provider: {
      '@type': 'Organization',
      name: 'Ziggy Technologies SAS',
      url: SITE_URL,
    },
  };

  return (
    <html lang={locale} dir={dir} className={`${geist.className} ${fredoka.variable}`} suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5, viewport-fit=cover" />
        <meta name="theme-color" content="#22C55E" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0A0A1A" media="(prefers-color-scheme: dark)" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="format-detection" content="telephone=no" />
      </head>
      <body className="min-h-screen bg-bg text-text-body antialiased">
        {/* Before the first paint: the Ziggy app / TV attributes (see app-shell.ts), the intro (website only), the theme. */}
        <script dangerouslySetInnerHTML={{ __html: `${SHELL_BOOT_SCRIPT};
  (function(){var d=document.documentElement;d.classList.add('js');try{if(!d.hasAttribute('data-app')&&!sessionStorage.getItem('ziggy:intro')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){d.dataset.intro='1'}}catch(e){}try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})()
`}} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ServiceWorker />
          <MotionProvider>
          <AppShellProvider>
          <a href="#main-content" className="web-only sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-green focus:text-white focus:rounded-lg">Skip to content</a>
          <ZiggyIntro />
          <ScrollProgress />
          <Navbar />
          <TvTopBar />
          <main id="main-content">{children}</main>
          <Footer />
          <BackToTop />
          <CookieConsent />
          <AppTabBar />
          <RewardCeremony />
          <BreakReminder />
          <Analytics />
          <SpeedInsights />
          </AppShellProvider>
          </MotionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
