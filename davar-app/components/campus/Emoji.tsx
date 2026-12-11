import type { CSSProperties } from 'react';

/**
 * Emoji visibles dans le campus.
 *
 * Les réactions utilisent les assets locaux pour rester lisibles sur tous les
 * appareils. Les salutations, elles, gardent les caractères exacts demandés,
 * notamment la variante de teint brun/métissé de 👋🏽.
 */
const ASSETS: Record<string, string> = {
  // Salutations exactes du prototype ; 🌚 utilise ici le visuel Microsoft Fluent Emoji.
  '🌚': '1f31a.svg',
  '👋🏽': '1f44b-1f3fd.svg',
  '🌤️': '1f324.svg',
  '🌛': '1f31b.svg',
  // Réactions du cours.
  '👋': '1f44b-1f3fd.svg',
  '👍': '1f44d-1f3fd.svg',
  '❤️': '2764.svg',
  '🔥': '1f525.svg',
  '👏': '1f44f-1f3fd.svg',
  '😂': '1f602.svg',
  '🤩': '1f929.svg',
};

export function Emoji({
  value,
  label,
  className = '',
  style,
}: {
  value: string;
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const fichier = ASSETS[value];
  if (!fichier) return <span className={className} role="img" aria-label={label ?? value}>{value}</span>;
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      className={`emoji-image ${className}`.trim()}
      src={`/emojis/${fichier}`}
      alt={label ?? value}
      role="img"
      style={style}
    />
  );
}
