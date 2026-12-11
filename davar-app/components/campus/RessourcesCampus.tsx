'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Icon, type NomIcone } from './Icon';
import type { Ressource } from '@/lib/server/ressources';

type Categorie = 'all' | 'book' | 'audio';

/**
 * Projection destinée à la bibliothèque : les clés internes de stockage restent
 * côté serveur. Tout, Livres et Audios restent trois filtres d'une seule page.
 */
export type RessourceCampus = Omit<Ressource, 'kind' | 'coverKey' | 'fileKey'> & {
  kind: 'book' | 'audio';
};

type Ordres = { book: Record<string, number>; audio: Record<string, number> };

type PropsRessourcesCampus = {
  ressources: RessourceCampus[];
  contenance: Record<string, { pages: number; pistes: number }>;
  categorie: Categorie;
  couvertures: Record<string, string | null>;
  ordres: Ordres;
};

const CATEGORIES: Array<{ id: Categorie; libelle: string; description: string; icone: NomIcone }> = [
  { id: 'all', libelle: 'Tout', description: 'Livres et audios disponibles', icone: 'layers' },
  { id: 'book', libelle: 'Livres', description: 'Tous vos livres', icone: 'book' },
  { id: 'audio', libelle: 'Audios', description: 'Tous vos audios', icone: 'headset' },
];

function minutes(secondes: number): string {
  const total = Math.max(0, Math.floor(secondes));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function libelleCategorie(kind: RessourceCampus['kind']): string {
  return kind === 'book' ? 'Livre' : 'Audio';
}

function progressionRessource(
  ressource: RessourceCampus,
  contenance: { pages: number; pistes: number }
): { ratio: number; pourcentage: number } | null {
  const position = Math.max(0, ressource.positionLecture ?? 0);
  const total = ressource.kind === 'book'
    ? contenance.pages
    : (ressource.durationMin ?? 0) * 60;
  if (total <= 0) return null;
  const ratio = Math.min(position / total, 1);
  return { ratio, pourcentage: Math.round(ratio * 100) };
}

/** Tout : commencé d'abord, puis progression la plus avancée, puis date d'ajout. */
function comparerAutomatique(
  a: RessourceCampus,
  b: RessourceCampus,
  contenance: Record<string, { pages: number; pistes: number }>
): number {
  const aPosition = a.positionLecture ?? 0;
  const bPosition = b.positionLecture ?? 0;
  const aCommence = aPosition > 0 ? 1 : 0;
  const bCommence = bPosition > 0 ? 1 : 0;
  if (aCommence !== bCommence) return bCommence - aCommence;
  if (aCommence) {
    const aProgression = progressionRessource(a, contenance[a.id] ?? { pages: 0, pistes: 0 })?.ratio ?? 0;
    const bProgression = progressionRessource(b, contenance[b.id] ?? { pages: 0, pistes: 0 })?.ratio ?? 0;
    if (aProgression !== bProgression) return bProgression - aProgression;
  }
  if (a.createdAtMs !== b.createdAtMs) return b.createdAtMs - a.createdAtMs;
  return a.title.localeCompare(b.title, 'fr');
}

function ordreFiltre(
  ressources: RessourceCampus[],
  categorie: Categorie,
  contenance: Record<string, { pages: number; pistes: number }>,
  ordres: Ordres
): RessourceCampus[] {
  const filtrees = categorie === 'all' ? ressources : ressources.filter((ressource) => ressource.kind === categorie);
  const automatiques = [...filtrees].sort((a, b) => comparerAutomatique(a, b, contenance));
  if (categorie === 'all') return automatiques;
  const ordre = ordres[categorie];
  return automatiques.sort((a, b) => {
    const rangA = ordre[a.id];
    const rangB = ordre[b.id];
    if (rangA !== undefined && rangB !== undefined) return rangA - rangB;
    if (rangA !== undefined) return -1;
    if (rangB !== undefined) return 1;
    return 0;
  });
}

function EntreeRessource({
  ressource,
  contenance,
  couverture,
  ordonnable,
  index,
  total,
  onMove,
  onDragStart,
  onDrop,
}: {
  ressource: RessourceCampus;
  contenance: { pages: number; pistes: number };
  couverture: string | null;
  ordonnable: boolean;
  index: number;
  total: number;
  onMove: (direction: -1 | 1) => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const estLivre = ressource.kind === 'book';
  const estAudio = ressource.kind === 'audio';
  const href = estLivre
    ? `/campus/ressources/livre/${ressource.id}`
    : `/campus/ressources/audio/${ressource.id}`;
  const position = ressource.positionLecture ?? 0;
  const progression = progressionRessource(ressource, contenance);

  return (
    <article
      className={`resource-entry resource-entry-${ressource.kind}${ordonnable ? ' resource-entry-orderable' : ''}`}
      draggable={ordonnable}
      onDragStart={(event) => {
        if (!ordonnable) return;
        event.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragOver={(event) => ordonnable && event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        if (ordonnable) onDrop();
      }}
    >
      {estLivre ? (
        <div className="resource-cover bk-cover">
          {couverture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="resource-cover-image" src={couverture} alt="" />
          ) : (
            <span className="bk-gen">{ressource.title}</span>
          )}
        </div>
      ) : (
        <div className="resource-audio-cover au-cover" aria-hidden="true">
          {couverture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="resource-cover-image" src={couverture} alt="" />
          ) : null}
          <span className="resource-audio-icon"><Icon nom="headset" taille={24} /></span>
        </div>
      )}

      <div className="resource-entry-body">
        <div className="row between" style={{ gap: 8 }}>
          <div className="eyebrow">{libelleCategorie(ressource.kind)}</div>
          {ordonnable && (
            <div className="resource-order-tools" aria-label="Modifier l’ordre">
              <button className="resource-order-button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Monter">
                ↑
              </button>
              <button className="resource-order-button" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Descendre">
                ↓
              </button>
            </div>
          )}
        </div>
        <h3>{ressource.title}</h3>
        {ressource.formationTitre ? <div className="xs faint">{ressource.formationTitre}</div> : null}
        {ressource.description ? <p className="small muted mt8">{ressource.description}</p> : null}

        <div className="resource-meta mt8">
          {ressource.durationMin ? <span>{ressource.durationMin} min</span> : null}
          {estLivre && contenance.pages > 0 ? <span>{contenance.pages} pages</span> : null}
          {estAudio && contenance.pistes > 0 ? <span>{contenance.pistes} piste(s)</span> : null}
        </div>

        {progression && (
          <div className="resource-progress mt12" aria-label={`Progression : ${progression.pourcentage} %`}>
            <div className="resource-progress-head">
              <span>Progression</span>
              <b>{progression.pourcentage}%</b>
            </div>
            <div className="resource-progress-track" aria-hidden="true">
              <span style={{ width: `${progression.pourcentage}%` }} />
            </div>
          </div>
        )}
        {position > 0 && (
          <div className="xs muted mt8">
            {estLivre ? `Vous vous êtes arrêté à la page ${position}.` : `Reprise à ${minutes(position)}.`}
          </div>
        )}

        <div className="resource-entry-actions mt16">
          {href && (estLivre || contenance.pistes > 0) ? (
            <Link className="btn btn-primary btn-sm" href={href}>
              <Icon nom={estLivre ? 'book' : 'headset'} taille={14} />{' '}
              {estLivre ? (position > 0 ? 'Continuer la lecture' : 'Commencer la lecture') : position > 0 ? 'Reprendre l’écoute' : 'Écouter'}
            </Link>
          ) : (
            <span className="xs faint">Ce contenu sera ouvert dès sa mise en ligne.</span>
          )}
        </div>
      </div>
    </article>
  );
}

export function RessourcesCampus({ ressources, contenance, categorie, couvertures, ordres }: PropsRessourcesCampus) {
  const [ordresLocaux, setOrdresLocaux] = useState<Ordres>(ordres);
  const [deplacee, setDeplacee] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [ordreAnime, setOrdreAnime] = useState(false);
  const liste = useMemo(
    () => ordreFiltre(ressources, categorie, contenance, ordresLocaux),
    [ressources, categorie, contenance, ordresLocaux]
  );

  function deplacerVers(index: number, cible: number) {
    if (categorie === 'all' || index === cible || index < 0 || cible < 0 || index >= liste.length || cible >= liste.length) return;
    const suivante = [...liste];
    const [element] = suivante.splice(index, 1);
    suivante.splice(cible, 0, element);
    const ids = suivante.map((ressource) => ressource.id);
    const ordre = Object.fromEntries(ids.map((id, rang) => [id, rang + 1]));
    setOrdresLocaux((actuel) => ({ ...actuel, [categorie]: ordre }));
    setOrdreAnime(true);
    window.setTimeout(() => setOrdreAnime(false), 260);
    setMessage(null);
    void fetch('/api/campus/ressources/ordre', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: categorie, resourceIds: ids }),
    }).then((reponse) => {
      if (!reponse.ok) setMessage('L’ordre n’a pas pu être enregistré.');
    }).catch(() => setMessage('L’ordre n’a pas pu être enregistré.'));
  }

  function changerOrdre(index: number, direction: -1 | 1) {
    deplacerVers(index, index + direction);
  }

  const titre = CATEGORIES.find((item) => item.id === categorie)?.libelle ?? 'Tout';
  const description = categorie === 'all'
    ? 'Livres et audios, classés automatiquement selon votre avancement puis leur date d’ajout.'
    : categorie === 'book'
      ? 'Tous vos livres, dans l’ordre que vous choisissez.'
      : 'Tous vos audios, dans l’ordre que vous choisissez.';

  return (
    <>
      <div className="page-head resource-page-head">
        <div>
          <h1>Bibliothèque</h1>
          <p>Retrouvez vos livres et vos audios au même endroit.</p>
        </div>
      </div>

      <nav className="resource-categories" aria-label="Catégories de la bibliothèque">
        {CATEGORIES.map((item) => {
          const total = item.id === 'all' ? ressources.length : ressources.filter((ressource) => ressource.kind === item.id).length;
          return (
            <Link
              key={item.id}
              href={item.id === 'all' ? '/campus/ressources' : `/campus/ressources?categorie=${item.id}`}
              className={`resource-category${categorie === item.id ? ' selected' : ''}`}
              aria-current={categorie === item.id ? 'page' : undefined}
            >
              <span className="resource-category-icon"><Icon nom={item.icone} taille={17} /></span>
              <span className="wrap">
                <b>{item.libelle}</b>
                <small>{item.description}</small>
              </span>
              <strong>{total}</strong>
            </Link>
          );
        })}
      </nav>

      {ressources.length === 0 ? (
        <div className="card card-pad resource-empty">
          <span className="resource-empty-icon"><Icon nom="layers" taille={25} /></span>
          <h2>Votre bibliothèque est vide pour l’instant.</h2>
          <p className="small muted mt8">Les livres et les audios apparaîtront ici dès leur publication.</p>
        </div>
      ) : liste.length === 0 ? (
        <div className="card card-pad resource-empty">
          <span className="resource-empty-icon"><Icon nom={categorie === 'book' ? 'book' : 'headset'} taille={25} /></span>
          <h2>{categorie === 'book' ? 'Aucun livre pour l’instant.' : 'Aucun audio pour l’instant.'}</h2>
          <p className="small muted mt8">
            Nous vous préviendrons dès qu’un {categorie === 'book' ? 'livre' : 'audio'} sera disponible.
          </p>
        </div>
      ) : (
        <section className="resource-group">
          <div className="cp-sec-h">
            <div>
              <h2>{titre}</h2>
              <p className="small muted mt4">{description}</p>
            </div>
            {categorie !== 'all' && <span className="xs faint">Utilisez les flèches ou faites glisser un élément pour le déplacer.</span>}
          </div>
          {message && <p className="xs profile-message-error mb8" role="status">{message}</p>}
          <div className={`grid resource-grid${ordreAnime ? ' resource-grid-ordering' : ''}`}>
            {liste.map((ressource, index) => (
              <EntreeRessource
                key={ressource.id}
                ressource={ressource}
                contenance={contenance[ressource.id] ?? { pages: 0, pistes: 0 }}
                couverture={couvertures[ressource.id] ?? null}
                ordonnable={categorie !== 'all'}
                index={index}
                total={liste.length}
                onMove={(direction) => changerOrdre(index, direction)}
                onDragStart={() => setDeplacee(ressource.id)}
                onDrop={() => {
                  if (!deplacee || deplacee === ressource.id) return;
                  const depart = liste.findIndex((element) => element.id === deplacee);
                  if (depart >= 0) deplacerVers(depart, index);
                  setDeplacee(null);
                }}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
