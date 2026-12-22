'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { messageDe, poster } from './api';

type MembreVue = {
  id: string;
  roles: string;
  email: string;
  nom: string;
  role: string;
  statut: string;
  confirme: boolean;
  estTest: boolean;
  derniereConnexionMs: number | null;
};

type EtudiantVue = { id: string; nom: string; email: string };
type AffectationVue = { staffId: string; staffNom: string; studentId: string; studentNom: string };

const LIBELLES: Record<string, string> = { admin: 'Propriétaire', staff: 'Membre du staff', student: 'Étudiant' };

/** Les sept rôles du prototype, et ce que chacun ouvre — écrit noir sur blanc. */
const ROLES_EQUIPE: Array<{ id: string; libelle: string; ouvre: string }> = [
  { id: 'coach', libelle: 'Coach', ouvre: 'Étudiants, Conversations (répondre), Évaluations' },
  { id: 'correcteur', libelle: 'Correcteur', ouvre: 'Évaluations (corriger), Conversations' },
  { id: 'assistant', libelle: 'Assistant pédagogique', ouvre: 'Étudiants, Évaluations (corriger)' },
  { id: 'contenu', libelle: 'Responsable de contenu', ouvre: 'Formations, Ressources, Évaluations' },
  { id: 'support', libelle: 'Support', ouvre: 'Conversations' },
  { id: 'analyste', libelle: 'Analyste', ouvre: 'Les écrans d’analyse (Analytics, Santé, Assistants, Badges, Activité), et rien d’autre' },
  {
    id: 'manager',
    libelle: 'Manager',
    ouvre: 'Tout, sauf les réglages du propriétaire et les quatre écrans de l’analyste',
  },
];

function rolesDe(valeur: string): string[] {
  return (valeur ?? '')
    .split(',')
    .map((morceau) => morceau.trim())
    .filter(Boolean);
}

/**
 * Nommer son équipe. Règle du projet : le propriétaire est unique.
 * Élever un second administrateur est refusé ; rétrograder le dernier est refusé aussi.
 */
export function EquipeOutils({
  equipe,
  suggestions,
  etudiants,
  affectations,
  estProprietaire,
}: {
  equipe: MembreVue[];
  suggestions: { email: string; nom: string }[];
  etudiants: EtudiantVue[];
  affectations: AffectationVue[];
  estProprietaire: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('staff');
  const [bilan, setBilan] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const staffDisponibles = equipe.filter(
    (membre) =>
      membre.role === 'staff' &&
      membre.statut === 'active' &&
      !membre.estTest &&
      rolesDe(membre.roles).some((role) => role === 'coach' || role === 'correcteur' || role === 'assistant')
  );
  const [staffAffecte, setStaffAffecte] = useState(staffDisponibles[0]?.id ?? '');
  const [etudiantAffecte, setEtudiantAffecte] = useState('');

  async function agir(corps: Record<string, unknown>) {
    setEnCours(true);
    const reponse = await poster('/api/direction/people', corps);
    setBilan({ ok: reponse.ok, texte: messageDe(reponse) });
    setEnCours(false);
    if (reponse.ok) router.refresh();
  }

  return (
    <div>
      {bilan && (
        <div className={`banner ${bilan.ok ? 'ok' : 'err'} mb16`} role="status">
          <span>{bilan.texte}</span>
        </div>
      )}

      {equipe.length === 0 ? (
        <div className="banner info mb16">
          <span>Vous êtes seul pour l&apos;instant. Nommez un membre de confiance ci-dessous : il pourra vous aider à diriger.</span>
        </div>
      ) : (
        <div className="card card-pad mb16" style={{ overflowX: 'auto' }}>
          <table className="dv-tbl">
            <thead>
              <tr>
                <th>Personne</th>
                <th>Rôle</th>
                <th>État</th>
                <th>Dernière connexion</th>
                <th>Rôle</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {equipe.map((membre) => (
                <tr key={membre.id}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{membre.nom}</div>
                    <div className="small muted">{membre.email}</div>
                  </td>
                  <td>
                    <select
                      className="inp"
                      style={{ maxWidth: 190 }}
                      value={membre.role}
                      disabled={enCours}
                      onChange={(e) => agir({ action: 'set-role', email: membre.email, role: e.target.value })}
                    >
                      <option value="admin">Propriétaire</option>
                      <option value="staff">Membre du staff</option>
                      <option value="student">Étudiant</option>
                    </select>
                  </td>
                  <td>
                    {membre.confirme ? (
                      <span className="dv-tag open">e-mail confirmé</span>
                    ) : (
                      <span className="dv-tag closed">e-mail non confirmé</span>
                    )}
                  </td>
                  <td className="small muted">
                    {membre.derniereConnexionMs ? new Date(membre.derniereConnexionMs).toLocaleDateString('fr-FR') : 'jamais'}
                  </td>
                  <td>
                    <div className="small muted">{LIBELLES[membre.role] ?? membre.role}</div>
                    {membre.estTest ? <span className="dv-tag">compte de test</span> : null}
                    {membre.role === 'staff' && (
                      <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                        {ROLES_EQUIPE.map((role) => {
                          const actif = rolesDe(membre.roles).includes(role.id);
                          return (
                            <button
                              key={role.id}
                              type="button"
                              className="dv-mini"
                              style={
                                actif
                                  ? { borderColor: 'var(--violet)', color: 'var(--violet)', background: 'var(--violet-soft)' }
                                  : undefined
                              }
                              title={role.ouvre}
                              aria-pressed={actif}
                              disabled={enCours}
                              onClick={() => {
                                const suivants = actif
                                  ? rolesDe(membre.roles).filter((r) => r !== role.id)
                                  : [...rolesDe(membre.roles), role.id];
                                agir({ action: 'roles-equipe', email: membre.email, roles: suivants.join(',') });
                              }}
                            >
                              {role.libelle}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="small muted">
                    <button
                      className="dv-mini"
                      disabled={enCours}
                      onClick={() => agir({ action: 'toggle-test', email: membre.email, estTest: !membre.estTest })}
                    >
                      {membre.estTest ? 'Compte réel' : 'Marquer test'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="banner info mb16">
        <span>
          Chaque membre du staff ne voit que les écrans de ses rôles — c&apos;est la règle du projet. Sans aucun rôle, une
          personne ne voit que sa vue d&apos;ensemble. Les rôles se posent et se retirent d&apos;un clic ci-dessus.
        </span>
      </div>

      <div className="card card-pad mb16">
        <h4 className="mb8">Périmètres étudiants</h4>
        <p className="small muted mb16">
          Un coach, un assistant pédagogique ou un correcteur ne reçoit aucune fiche par défaut : affectez ici les
          étudiants dont il est responsable. Le serveur applique cette liste aux pages, aux conversations et aux décisions.
          {!estProprietaire && ' Seul le Super Administrateur peut modifier ces affectations.'}
        </p>
        {staffDisponibles.length === 0 || etudiants.length === 0 ? (
          <p className="small muted">Créez d&apos;abord un membre du staff pédagogique actif et un compte étudiant réel.</p>
        ) : (
          <>
            <div className="grid g3" style={{ gap: 12 }}>
              <label className="field" style={{ marginBottom: 8 }}>
                <span>Membre</span>
                <select className="inp" value={staffAffecte} onChange={(e) => setStaffAffecte(e.target.value)}>
                  {staffDisponibles.map((membre) => <option key={membre.id} value={membre.id}>{membre.nom} · {membre.email}</option>)}
                </select>
              </label>
              <label className="field" style={{ marginBottom: 8 }}>
                <span>Étudiant</span>
                <select className="inp" value={etudiantAffecte} onChange={(e) => setEtudiantAffecte(e.target.value)}>
                  <option value="">Choisir un étudiant</option>
                  {etudiants.map((etudiant) => <option key={etudiant.id} value={etudiant.id}>{etudiant.nom} · {etudiant.email}</option>)}
                </select>
              </label>
              <div className="field" style={{ justifyContent: 'end' }}>
                <span aria-hidden="true">&nbsp;</span>
                <button
                  className="btn btn-primary"
                  disabled={!estProprietaire || enCours || !staffAffecte || !etudiantAffecte}
                  onClick={() => agir({ action: 'affecter-etudiant', staffId: staffAffecte, studentId: etudiantAffecte })}
                >
                  Affecter l&apos;étudiant
                </button>
              </div>
            </div>
            {affectations.length > 0 && (
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {affectations.map((affectation) => (
                  <span className="badge b-violet" key={`${affectation.staffId}-${affectation.studentId}`}>
                    {affectation.staffNom} → {affectation.studentNom}
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Retirer ${affectation.studentNom}`}
                      title="Retirer l’affectation"
                      disabled={!estProprietaire || enCours}
                      onClick={() => agir({ action: 'retirer-affectation', staffId: affectation.staffId, studentId: affectation.studentId })}
                      style={{ marginLeft: 5 }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="card card-pad">
        <h4 className="mb8">Nommer quelqu&apos;un</h4>
        <p className="small muted mb16">
          La personne doit d&apos;abord avoir créé son compte sur le campus. Un membre du staff peut tout consulter ; seul le
          propriétaire peut modifier.
        </p>
        <div className="grid g3" style={{ gap: 12 }}>
          <div className="field" style={{ marginBottom: 8 }}>
            <label htmlFor="eq-email">Adresse e-mail</label>
            <input id="eq-email" className="inp" value={email} onChange={(e) => setEmail(e.target.value)} list="eq-suggestions" placeholder="adresse@exemple.com" />
            <datalist id="eq-suggestions">
              {suggestions.map((suggestion) => (
                <option key={suggestion.email} value={suggestion.email}>
                  {suggestion.nom}
                </option>
              ))}
            </datalist>
          </div>
          <div className="field" style={{ marginBottom: 8 }}>
            <label htmlFor="eq-role">Rôle</label>
            <select id="eq-role" className="inp" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="staff">Membre du staff</option>
              <option value="admin">Propriétaire (transféré)</option>
            </select>
          </div>
        </div>
        <button className="btn btn-primary" disabled={enCours || !email.includes('@')} onClick={() => agir({ action: 'set-role', email, role })}>
          Attribuer ce rôle
        </button>
      </div>
    </div>
  );
}
