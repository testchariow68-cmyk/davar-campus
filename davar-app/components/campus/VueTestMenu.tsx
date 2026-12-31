'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export type VueTestItem = { id: string; libelle: string; role?: string };

/**
 * « Tester une vue » — bouton du propriétaire, invisible pour tout le monde d'autre.
 * Le menu ouvre uniquement les comptes de test préparés depuis « Vues de test ».
 */
export function VueTestMenu({ vues }: { vues: VueTestItem[] }) {
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const ancre = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ouvert) return;
    const fermer = (evenement: MouseEvent) => {
      if (ancre.current && !ancre.current.contains(evenement.target as Node)) setOuvert(false);
    };
    document.addEventListener('click', fermer);
    return () => document.removeEventListener('click', fermer);
  }, [ouvert]);

  async function entrer(vue: VueTestItem) {
    setEnCours(true);
    try {
      const reponse = await fetch('/api/direction/view-as', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'entrer', id: vue.id }),
      });
      if (reponse.ok) {
        // Une vue étudiant doit ouvrir le campus ; une vue d'équipe reste dans
        // la coquille Direction. Rester sur l'ancienne route créait une fausse
        // Direction vide pour la vue étudiant.
        window.location.href = vue.role === 'student' ? '/campus' : '/direction';
        return;
      }
    } catch {
      /* réseau indisponible : on laisse le bouton tel quel */
    }
    setEnCours(false);
  }

  return (
    <div className="dd-anchor" ref={ancre}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setOuvert((etat) => !etat)}
        disabled={enCours}
      >
        <Icon nom="eye" taille={14} /> Tester une vue
      </button>
      {ouvert && (
        <div className="dd-menu view-dd" style={{ minWidth: 290, right: 0, left: 'auto' }}>
          {vues.length === 0 ? (
            <div className="view-dd-empty" style={{ padding: '12px 14px' }}>
              <div className="small"><b>Aucune vue préparée</b></div>
              <div className="xs muted" style={{ marginTop: 5 }}>
                Préparez les comptes de test pour voir le campus comme un étudiant ou comme chaque rôle de l’équipe.
              </div>
              <Link className="btn btn-primary btn-sm" style={{ marginTop: 10 }} href="/direction/vues-test" onClick={() => setOuvert(false)}>
                Ouvrir Vues de test
              </Link>
            </div>
          ) : (
            <>
              <div className="xs muted" style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
                Comptes test uniquement. Vous gardez vos droits et revenez par « Quitter ».
              </div>
              {vues.map((vue) => (
                <button
                  key={vue.id}
                  type="button"
                  className="dd-item"
                  style={{ width: '100%', background: 'none', border: 'none', textAlign: 'left' }}
                  onClick={() => void entrer(vue)}
                >
                  <Icon nom="eye" taille={15} /> {vue.libelle}
                </button>
              ))}
              <Link className="dd-item" href="/direction/vues-test" onClick={() => setOuvert(false)}>
                <Icon nom="settings" taille={15} /> Gérer les vues de test
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
