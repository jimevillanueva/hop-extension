import { VerdictLevel } from '../types';

/** Frase corta que explica qué es Hop; se usa como subtítulo y tooltip en toda la extensión. */
export const HOP_TAGLINE = 'Hop analiza qué tan fácil es llegar a este alojamiento en transporte público';

/** Paleta base compartida por el badge de resultados, la tarjeta flotante y el popup. */
export const HOP_COLORS = {
  ink: '#1A2233',
  inkSoft: '#4A5365',
  muted: '#6B7485',
  line: '#E1E5EB',
  lineStrong: '#D5DAE2',
  surface: '#FFFFFF',
  surfaceAlt: '#F6F7F9',
} as const;

/** Colores del semáforo de ubicación (bien / regular / mal conectado). */
export const VERDICT_TONE: Record<VerdictLevel, { bg: string; border: string; text: string; dot: string }> = {
  easy: { bg: '#E8F7EE', border: '#BFE6CE', text: '#0B6B36', dot: '#12A150' },
  ok: { bg: '#FFF6DB', border: '#F3DC9A', text: '#7A5200', dot: '#E0A100' },
  hard: { bg: '#FDECEC', border: '#F5C2C4', text: '#A12127', dot: '#E5484D' },
};
