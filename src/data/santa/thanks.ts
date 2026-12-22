import type { L } from '@/lib/i18n-text';

/**
 * What a child can say thank you for after Christmas: moments, not presents
 * (some children had few, and this letter is not a second wish list).
 */
export type SantaThanks = { id: string; emoji: string; color: string; label: L };

export const SANTA_THANKS: SantaThanks[] = [
  { id: 'surprise', emoji: '🎁', color: '#e03131', label: { fr: 'La surprise', en: 'The surprise' } },
  { id: 'sapin', emoji: '🎄', color: '#2b8a3e', label: { fr: 'Le sapin qui brille', en: 'The sparkling tree' } },
  { id: 'calin', emoji: '🤗', color: '#e8590c', label: { fr: 'Les gros câlins', en: 'The big hugs' } },
  { id: 'famille', emoji: '👨‍👩‍👧', color: '#1971c2', label: { fr: 'Être ensemble', en: 'Being together' } },
  { id: 'gateau', emoji: '🍰', color: '#c2255c', label: { fr: 'Le bon gâteau', en: 'The yummy cake' } },
  { id: 'chanson', emoji: '🎶', color: '#7048e8', label: { fr: 'Les chansons', en: 'The songs' } },
  { id: 'jeux', emoji: '🎲', color: '#0c8599', label: { fr: 'Jouer tous ensemble', en: 'Playing all together' } },
  { id: 'histoire', emoji: '📖', color: '#9c36b5', label: { fr: 'L’histoire du soir', en: 'The bedtime story' } },
  { id: 'rire', emoji: '😄', color: '#f08c00', label: { fr: 'Les fous rires', en: 'The giggles' } },
  { id: 'neige', emoji: '❄️', color: '#1c7ed6', label: { fr: 'L’hiver dehors', en: 'Winter outside' } },
  { id: 'lumieres', emoji: '✨', color: '#5f3dc4', label: { fr: 'Les jolies lumières', en: 'The pretty lights' } },
  { id: 'dodo', emoji: '😴', color: '#364fc7', label: { fr: 'La grasse matinée', en: 'Sleeping in' } },
];

export const thanksById = (id: string): SantaThanks | undefined => SANTA_THANKS.find((t) => t.id === id);
