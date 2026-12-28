'use client';

import { useState, type CSSProperties } from 'react';
import { BadgeSymbole } from './BadgeSymbole';
import { Icon } from './Icon';

type Badge = {
  id: string;
  name: string;
  cat: string;
  icon: string;
  description: string | null;
  shortText: string | null;
  emotionText: string | null;
  obtenuLeMs: number;
  source: string;
  personnalise?: {
    assetSvg: string;
    assetAlt: string;
  };
};

type Palette = { fond: string; centre: string; bord: string };

/** Palettes des six emblèmes du prototype, conservées sans génération d’icône. */
const PALETTES: Record<string, Palette> = {
  BADGE_PREMIER_PAS: { fond: 'var(--violet-deep)', centre: '#F5F1E6', bord: '#D9B662' },
  BADGE_EN_ROUTE: { fond: '#7B6CB7', centre: '#5B6BB5', bord: '#F5F1E6' },
  BADGE_REGULARITE: { fond: '#9CAF97', centre: 'var(--violet-deep)', bord: '#C9A24B' },
  BADGE_PERSEVERANCE: { fond: '#B7791F', centre: '#D9B662', bord: '#2A1A4A' },
  BADGE_RETOUR_EN_FORCE: { fond: '#B87352', centre: '#C99A8E', bord: 'var(--violet-deep)' },
  BADGE_MISSION_ACCOMPLIE: { fond: '#D9B662', centre: '#F5F1E6', bord: 'var(--violet-deep)' },
};

function palette(badge: Badge): Palette {
  return PALETTES[badge.id] ?? {
    fond: 'var(--violet)',
    centre: '#F5F1E6',
    bord: 'var(--gold)',
  };
}

function dateLisible(atMs: number): string {
  return new Date(atMs).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function categorieLisible(cat: string): string {
  if (cat === 'formation') return 'DISTINCTION DE FORMATION';
  if (cat === 'accomplissement') return 'DISTINCTION D’ACCOMPLISSEMENT';
  return 'DISTINCTION DE PARCOURS';
}

function Embleme({ badge, taille }: { badge: Badge; taille: number }) {
  const couleurs = palette(badge);
  const style = {
    '--rw-fond': couleurs.fond,
    '--rw-centre': couleurs.centre,
    '--rw-bord': couleurs.bord,
    width: taille,
    height: taille,
  } as CSSProperties;

  return (
    <span className="rw-emblem" style={style} aria-hidden="true">
      <span className="rw-emblem-inner">
        <BadgeSymbole
          icon={badge.icon}
          assetSvg={badge.personnalise?.assetSvg}
          alt={badge.personnalise?.assetAlt ?? badge.name}
          taille={Math.max(22, Math.round(taille * 0.48))}
        />
      </span>
    </span>
  );
}

function FicheDistinction({ badge, onClose }: { badge: Badge; onClose: () => void }) {
  return (
    <div className="rw-detail-veil" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="rw-detail-sheet" role="dialog" aria-modal="true" aria-labelledby="rw-detail-title">
        <button className="rw-close" type="button" onClick={onClose} title="Fermer" aria-label="Fermer">
          <Icon nom="x" taille={16} />
        </button>
        <div className="rw-detail-content">
          <div className="xs rw-detail-category">{categorieLisible(badge.cat)}</div>
          <div className="rw-detail-emblem"><Embleme badge={badge} taille={120} /></div>
          <h2 id="rw-detail-title">{badge.name}</h2>
          <div className="xs muted mb8">
            Obtenue le {dateLisible(badge.obtenuLeMs)} · {badge.source === 'manuel' ? 'attribuée par l’académie' : 'attribuée automatiquement'}
          </div>
          {badge.shortText && <p className="small rw-detail-short">{badge.shortText}</p>}
          {badge.emotionText && <p className="small muted rw-detail-emotion">{badge.emotionText}</p>}
          {badge.description && <div className="xs faint rw-detail-description">{badge.description}</div>}
        </div>
        <div className="rw-detail-foot">
          <button className="btn btn-primary" type="button" onClick={onClose}>Merci</button>
        </div>
      </div>
    </div>
  );
}

/**
 * MES RÉCOMPENSES — même hiérarchie que `vRewards()` du prototype :
 * dernière distinction mise en avant, galerie des distinctions obtenues, puis
 * la phrase discrète qui invite à continuer. Il n’y a pas de grille « à
 * conquérir » inventée par l’application.
 */
export function RecompensesCampus({ obtenus, total }: { obtenus: Badge[]; total: number }) {
  const [fiche, setFiche] = useState<Badge | null>(null);
  const derniere = obtenus[0];

  if (!derniere) {
    return (
      <div className="empty">
        <Icon nom="award" taille={30} />
        <div className="mt8" style={{ fontWeight: 700, color: 'var(--muted)' }}>
          Votre collection commence ici
        </div>
        <div className="xs mt4">
          Vos distinctions apparaîtront au fil de votre parcours — chacune raconte une étape que vous avez réellement franchie.
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rw-hero card card-pad">
        <div className="rw-hero-emblem"><Embleme badge={derniere} taille={110} /></div>
        <div className="wrap">
          <div className="eyebrow">Votre dernière distinction</div>
          <h3 className="rw-hero-name">{derniere.name}</h3>
          {derniere.shortText && <p className="small muted">{derniere.shortText}</p>}
          <div className="xs faint mt8">Obtenue le {dateLisible(derniere.obtenuLeMs)}</div>
          <button className="btn btn-sm mt8" type="button" onClick={() => setFiche(derniere)}>Revoir la fiche</button>
        </div>
      </div>

      <div className="rw-gallery">
        {obtenus.map((badge) => (
          <button className="rw-card card" type="button" key={badge.id} onClick={() => setFiche(badge)}>
            <Embleme badge={badge} taille={62} />
            <b>{badge.name}</b>
            <span className="xs muted">{dateLisible(badge.obtenuLeMs)}</span>
            {badge.shortText && <span className="xs faint rw-card-short">{badge.shortText}</span>}
          </button>
        ))}
      </div>

      {obtenus.length < total && (
        <div className="rw-mystery">Certaines distinctions ne se découvrent qu’en avançant.</div>
      )}

      {fiche && <FicheDistinction badge={fiche} onClose={() => setFiche(null)} />}
    </>
  );
}
