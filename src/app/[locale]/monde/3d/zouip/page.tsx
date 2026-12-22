import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { ZouipPlayer } from '@/components/games3d/ZouipPlayer';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return {
    ...(locale === 'fr'
      ? {
          title: 'Ziggy Zouip ! : jeu 3D de soucoupe pour enfants | Ziggy',
          description: 'Pilote la soucoupe de Ziggy, soulève tout et grandis : des fraises aux maisons, dans 5 mondes en 3D. Pour compter en s’amusant, seul ou à deux.',
        }
      : {
          title: 'Ziggy Zouip! — 3D saucer game for kids',
          description: 'Fly Ziggy’s saucer, lift everything and grow: from strawberries to houses, in 5 worlds in 3D. Counting made fun, alone or with a friend.',
        }),
    alternates: alternatesFor(locale, '/monde/3d/zouip'),
  };
}

export default async function ZouipPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ZouipPlayer />;
}
