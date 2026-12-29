import ConnexionScreen from './(auth)/connexion/ConnexionScreen';

/**
 * ACCUEIL = PAGE DE CONNEXION.
 *
 * Le prototype n'a PAS de page d'accueil. Son routeur (js/app.js, lignes 17 a
 * 20) envoie tout visiteur non connecté directement sur la page de connexion,
 * quelle que soit l'adresse demandée. Une page « Campus privé » avait été
 * ajoutée ici : elle n'existe nulle part dans le prototype, elle est donc
 * supprimée. Le campus en ligne est le jumeau du prototype, sans ajout.
 *
 * Le composant est partagé avec /connexion, mais la page de route /connexion
 * n'est jamais importée comme un sous-composant : cela évite une ambiguïté du
 * rendu RSC/vinext sur le Worker Cloudflare.
 */
export const metadata = { title: 'Connexion — Davar Académie Campus' };
export const dynamic = 'force-dynamic';

export default ConnexionScreen;
