import { Icon, type NomIcone } from './Icon';

/**
 * Affiche l'icône historique du prototype ou, pour un badge ajouté, son SVG
 * généré côté serveur. Le SVG passe par une data URL : aucune balise fournie par
 * une entrée utilisateur n'est injectée dans le document.
 */
export function BadgeSymbole({
  icon,
  assetSvg,
  alt,
  taille = 24,
  className = '',
}: {
  icon: string;
  assetSvg?: string | null;
  alt?: string;
  taille?: number;
  className?: string;
}) {
  if (assetSvg) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={`badge-symbol-image ${className}`.trim()}
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(assetSvg)}`}
        alt={alt ?? ''}
        width={taille}
        height={taille}
      />
    );
  }
  const nom = icon as NomIcone;
  return <Icon nom={nom} taille={taille} className={className} />;
}
