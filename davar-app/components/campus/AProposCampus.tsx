'use client';

import { useEffect } from 'react';
import { Icon } from './Icon';
import { SupportFab } from './SupportFab';
import type { Contacts } from './PanneauAide';

/**
 * À PROPOS — une page dans le campus, pas un nouvel onglet.
 *
 * Le texte est volontairement structuré en trois parties : la structure,
 * l'expérience Campus et la confidentialité. La rédaction éditoriale et
 * juridique pourra remplacer ces paragraphes sans changer l'intégration.
 */
export function AProposCampus({ contacts, onFermer }: { contacts: Contacts; onFermer: () => void }) {
  useEffect(() => {
    const overflowAvant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function fermerAvecEchap(event: KeyboardEvent) {
      if (event.key === 'Escape') onFermer();
    }
    document.addEventListener('keydown', fermerAvecEchap);
    return () => {
      document.body.style.overflow = overflowAvant;
      document.removeEventListener('keydown', fermerAvecEchap);
    };
  }, [onFermer]);

  return (
    <div
      className="about-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onFermer();
      }}
    >
      <section className="about-sheet">
        <header className="about-head">
          <div className="wrap">
            <div className="eyebrow">Davar Académie</div>
            <h1 id="about-title">À propos de notre Campus</h1>
            <p>
              Un espace d&apos;apprentissage pensé pour avancer avec méthode, trouver de l&apos;aide et garder une trace claire de son parcours.
            </p>
          </div>
          <button className="icon-btn about-close" type="button" onClick={onFermer} aria-label="Fermer la page À propos" title="Fermer">
            <Icon nom="x" taille={19} />
          </button>
        </header>

        <nav className="about-nav" aria-label="Sections de la page À propos">
          <a href="#about-structure">Notre structure</a>
          <a href="#about-campus">Le Campus</a>
          <a href="#about-confidentialite">Confidentialité</a>
        </nav>

        <div className="about-scroll">
          <section className="about-section" id="about-structure">
            <span className="about-number">01</span>
            <div>
              <div className="eyebrow">Notre structure</div>
              <h2>Une académie construite autour de la progression</h2>
              <p>
                Davar Académie rassemble une équipe, des formateurs et des ressources pour accompagner chaque étudiant de la découverte à la maîtrise.
                Les formations sont organisées en chapitres, modules et cours afin que chaque étape soit lisible et atteignable.
              </p>
              <p>
                La structure pourra présenter ici son histoire, ses valeurs, ses formateurs et les engagements qui donnent son sens à l&apos;académie.
              </p>
            </div>
          </section>

          <section className="about-section" id="about-campus">
            <span className="about-number">02</span>
            <div>
              <div className="eyebrow">Le Campus</div>
              <h2>Un lieu pour apprendre, pratiquer et être accompagné</h2>
              <p>
                Le Campus réunit vos cours, votre progression, vos exercices, vos certificats, vos ressources et les échanges avec votre coach.
                Vous pouvez reprendre une leçon là où vous l&apos;avez laissée et demander de l&apos;aide sans quitter votre parcours.
              </p>
              <div className="about-points">
                <span><Icon nom="play" taille={14} /> Des cours au format adapté à chaque contenu</span>
                <span><Icon nom="message" taille={14} /> Un échange avec l&apos;équipe et le coach</span>
                <span><Icon nom="shield" taille={14} /> Une progression personnelle et privée</span>
              </div>
            </div>
          </section>

          <section className="about-section" id="about-confidentialite">
            <span className="about-number">03</span>
            <div>
              <div className="eyebrow">Confidentialité</div>
              <h2>Vos données restent au service de votre apprentissage</h2>
              <p>
                Nous ne demandons que les informations nécessaires au fonctionnement du compte, à l&apos;accès aux formations, au suivi de progression et à l&apos;assistance.
                Les données biométriques ne sont jamais envoyées au Campus : l&apos;appareil conserve la vérification et la plateforme ne reçoit qu&apos;une clé publique.
              </p>
              <ul className="about-list">
                <li>Les échanges avec le support restent attachés à votre compte pour permettre un suivi réel.</li>
                <li>Vous pouvez demander l&apos;accès, la correction ou la suppression des informations qui vous concernent.</li>
                <li>La politique de confidentialité complète, ses durées et les coordonnées du responsable seront publiées ici avant la mise en production.</li>
              </ul>
              <p className="xs muted">
                Cette page constitue l&apos;emplacement de référence de la politique de confidentialité de Davar Académie.
              </p>
            </div>
          </section>
        </div>

        <footer className="about-foot">
          <span className="xs muted">Davar Académie · Campus</span>
          <button className="btn btn-primary btn-sm" type="button" onClick={onFermer}>Fermer</button>
        </footer>
      </section>

      <SupportFab
        whatsapp={contacts.whatsapp}
        telephone={contacts.telephone}
        courriel={contacts.courriel}
      />
    </div>
  );
}
