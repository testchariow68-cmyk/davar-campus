'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { messageDe, poster } from './api';

type EtudiantVue = { id: string; nom: string };
type BadgeVue = { id: string; name: string; cat: string };
type Reglages = { absenceDays: number; periodDays: number; minActiveDays: number };
type GenerationBadge = { gemini: boolean; qwen: boolean; mode: 'gemini puis Qwen' | 'Qwen puis Gemini' | 'symbole local uniquement' };

/**
 * RÉCOMPENSES — les trois gestes de l'écran du prototype : enregistrer les
 * réglages du moteur, attribuer une distinction à la main (avec son motif), et
 * vérifier le cycle (rappels d'absence + distinctions du temps).
 *
 * Le propriétaire seul voit les réglages : ils changent le comportement de tout
 * le campus. Le manager peut, lui, attribuer une distinction et lancer le cycle.
 */
export function RecompensesOutils({
  reglages,
  etudiants,
  badges,
  proprietaire,
  generation,
}: {
  reglages: Reglages;
  etudiants: EtudiantVue[];
  badges: BadgeVue[];
  proprietaire: boolean;
  generation: GenerationBadge;
}) {
  const router = useRouter();
  const [bilan, setBilan] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);

  const [absenceDays, setAbsenceDays] = useState(String(reglages.absenceDays));
  const [periodDays, setPeriodDays] = useState(String(reglages.periodDays));
  const [minActiveDays, setMinActiveDays] = useState(String(reglages.minActiveDays));
  const reglagesModifies =
    absenceDays !== String(reglages.absenceDays) ||
    periodDays !== String(reglages.periodDays) ||
    minActiveDays !== String(reglages.minActiveDays);

  const [choix, setChoix] = useState({ userId: etudiants[0]?.id ?? '', badgeId: badges[0]?.id ?? '', motif: '' });
  const [nouveau, setNouveau] = useState({ label: '', fonction: '', moment: '', conditions: '' });

  async function agir(corps: Record<string, unknown>) {
    setEnCours(true);
    const reponse = await poster('/api/direction/recompenses', corps);
    setBilan({ ok: reponse.ok, texte: messageDe(reponse) });
    setEnCours(false);
    if (reponse.ok) router.refresh();
  }

  async function creerBadge() {
    setEnCours(true);
    const reponse = await poster('/api/direction/recompenses', { action: 'creer_personnalise', ...nouveau });
    setBilan({ ok: reponse.ok, texte: messageDe(reponse) });
    setEnCours(false);
    if (reponse.ok) {
      setNouveau({ label: '', fonction: '', moment: '', conditions: '' });
      router.refresh();
    }
  }

  return (
    <>
      {bilan && (
        <div className={`banner ${bilan.ok ? 'info' : 'warn'} mb16`} role="status">
          <span>{bilan.texte}</span>
        </div>
      )}

      <div className="grid g2 mb16" style={{ alignItems: 'start' }}>
        <div className="card card-pad">
          <div className="eyebrow mb8">Attribution manuelle (situation exceptionnelle)</div>
          <div className="field">
            <label>Étudiant</label>
            <select
              className="inp"
              value={choix.userId}
              onChange={(evenement) => setChoix({ ...choix, userId: evenement.target.value })}
            >
              {etudiants.map((etudiant) => (
                <option key={etudiant.id} value={etudiant.id}>
                  {etudiant.nom}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Distinction</label>
            <select
              className="inp"
              value={choix.badgeId}
              onChange={(evenement) => setChoix({ ...choix, badgeId: evenement.target.value })}
            >
              {badges.map((badge) => (
                <option key={badge.id} value={badge.id}>
                  {badge.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Motif (consigné dans l&apos;historique)</label>
            <input
              className="inp"
              placeholder="Ex. reprise exceptionnelle validée par le coach"
              value={choix.motif}
              onChange={(evenement) => setChoix({ ...choix, motif: evenement.target.value })}
            />
          </div>
          <button
            className="btn btn-gold btn-sm"
            disabled={enCours || !etudiants.length || !badges.length}
            onClick={() => agir({ action: 'attribuer', ...choix })}
          >
            Attribuer
          </button>
          <div className="xs faint mt8">
            Consigné avec le mode MANUEL, et votre nom à côté. Un étudiant ne peut jamais s&apos;attribuer une distinction
            lui-même.
          </div>
        </div>
      </div>

      {proprietaire && (
        <div className="card card-pad custom-badge-editor mb16">
          <div className="custom-badge-editor-copy">
            <div className="eyebrow mb8">Ajouter une distinction</div>
            <h2>Créer un badge supplémentaire</h2>
            <p className="small muted mt4">
              Les badges du prototype ne sont pas modifiés. Saisissez vous-même le sens du nouveau badge : le moteur
              génère seulement un symbole visuel cohérent, jamais sa règle métier.
            </p>
            <div className="custom-badge-engine mt8" role="status">
              <span className={`custom-badge-engine-dot ${generation.mode === 'symbole local uniquement' ? 'local' : 'online'}`} />
              <span>
                {generation.mode === 'symbole local uniquement'
                  ? 'Symbole local sécurisé : Gemini et Qwen ne sont pas configurés.'
                  : `Génération optionnelle : ${generation.mode}. Les clés restent côté serveur.`}
              </span>
            </div>
          </div>
          <div className="custom-badge-form">
            <div className="field">
              <label htmlFor="badge-label">Libellé du badge</label>
              <input
                id="badge-label"
                className="inp"
                maxLength={80}
                value={nouveau.label}
                onChange={(evenement) => setNouveau({ ...nouveau, label: evenement.target.value })}
                placeholder="Ex. Voix posée"
              />
            </div>
            <div className="field">
              <label htmlFor="badge-fonction">Fonction du badge</label>
              <textarea
                id="badge-fonction"
                className="inp"
                rows={2}
                maxLength={400}
                value={nouveau.fonction}
                onChange={(evenement) => setNouveau({ ...nouveau, fonction: evenement.target.value })}
                placeholder="Ce que cette distinction reconnaît."
              />
            </div>
            <div className="field">
              <label htmlFor="badge-moment">Moment d&apos;attribution</label>
              <input
                id="badge-moment"
                className="inp"
                maxLength={200}
                value={nouveau.moment}
                onChange={(evenement) => setNouveau({ ...nouveau, moment: evenement.target.value })}
                placeholder="Ex. après la validation du troisième exercice"
              />
            </div>
            <div className="field">
              <label htmlFor="badge-conditions">Conditions</label>
              <textarea
                id="badge-conditions"
                className="inp"
                rows={3}
                maxLength={1_000}
                value={nouveau.conditions}
                onChange={(evenement) => setNouveau({ ...nouveau, conditions: evenement.target.value })}
                placeholder="Conditions métier à conserver et appliquer par l’équipe."
              />
              <div className="hint">Ces conditions sont enregistrées comme vous les écrivez. Elles ne déclenchent pas encore une attribution automatique.</div>
            </div>
            <button
              className="btn btn-primary"
              disabled={enCours || nouveau.label.trim().length < 2 || nouveau.fonction.trim().length < 3 || nouveau.moment.trim().length < 2 || nouveau.conditions.trim().length < 3}
              onClick={() => void creerBadge()}
            >
              Ajouter le badge
            </button>
          </div>
        </div>
      )}

      {proprietaire && (
        <div className="card card-pad reward-engine-card mb16">
          <div className="eyebrow mb8">Réglages du moteur</div>
          <p className="small muted mb16">Réglez les rappels après avoir préparé les contenus et les actions de récompense.</p>
          <div className="field">
            <label>Absence avant rappel (jours)</label>
            <input
              className="inp"
              type="number"
              min={1}
              value={absenceDays}
              onChange={(evenement) => setAbsenceDays(evenement.target.value)}
            />
            <div className="hint">
              Rappel chaleureux à J+{absenceDays || '—'}, puis à chaque nouveau cycle (
              {Number(absenceDays) * 2 || '—'} j, {Number(absenceDays) * 3 || '—'} j…). Jamais culpabilisant.
            </div>
          </div>
          <div className="row reward-engine-fields" style={{ gap: 8 }}>
            <div className="field wrap">
              <label>Régularité — période (jours)</label>
              <input
                className="inp"
                type="number"
                min={1}
                value={periodDays}
                onChange={(evenement) => setPeriodDays(evenement.target.value)}
              />
            </div>
            <div className="field wrap">
              <label>Jours actifs minimum</label>
              <input
                className="inp"
                type="number"
                min={1}
                value={minActiveDays}
                onChange={(evenement) => setMinActiveDays(evenement.target.value)}
              />
            </div>
          </div>
          <button
            className="btn btn-primary btn-sm"
            disabled={enCours || !reglagesModifies}
            onClick={() => void agir({ action: 'reglages', absenceDays, periodDays, minActiveDays })}
          >
            Enregistrer les réglages
          </button>
          <div className="divider" />
          <div className="eyebrow mb8">Cycle d&apos;assiduité</div>
          <p className="small muted mb8">
            Les rappels partent à la demande : rejouer la vérification ne double rien.
          </p>
          <button className="btn btn-sm" disabled={enCours} onClick={() => void agir({ action: 'verifier' })}>
            Vérifier le cycle maintenant
          </button>
        </div>
      )}

      {!proprietaire && (
        <p className="xs faint mb16">
          Les réglages du moteur (rappel d&apos;absence, régularité) restent au propriétaire : ils changent le comportement
          de tout le campus. Vous pouvez attribuer une distinction et vérifier le cycle.
        </p>
      )}
    </>
  );
}
