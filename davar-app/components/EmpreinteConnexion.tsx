'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from './campus/Icon';
import { routeApresConnexion } from '@/lib/role-route';
import {
  base64urlVersOctets,
  capacite,
  comptesDeCetAppareil,
  octetsVersBase64url,
} from '@/lib/client/empreinte';

/**
 * L'EMPREINTE SUR L'ÉCRAN DE CONNEXION — le bouton `gl-fp` du prototype.
 *
 * Il n'apparaît QUE si cet appareil garde déjà une empreinte pour un compte du
 * campus : sinon, rien ne s'affiche, plutôt qu'un bouton qui échouerait. Et
 * comme le prototype, il se propose de lui-même au premier affichage — un seul
 * geste suffit alors pour entrer.
 */
export function EmpreinteConnexion() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    let vivant = true;
    capacite().then((cap) => {
      if (!vivant) return;
      setVisible(cap.api && comptesDeCetAppareil().length > 0);
    });
    return () => {
      vivant = false;
    };
  }, []);

  async function connecter(silencieux = false) {
    if (enCours) return;
    setEnCours(true);
    try {
      const preparation = await fetch('/api/auth/empreinte', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'defi-connexion' }),
      }).then((reponse) => reponse.json().catch(() => ({})));
      const options = preparation.options as { challenge: string; timeout: number; userVerification: string; rpId: string };
      if (!preparation.ok || !options?.challenge) {
        if (!silencieux) setMessage('Empreinte indisponible pour le moment.');
        return;
      }

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: base64urlVersOctets(options.challenge),
          timeout: options.timeout,
          userVerification: 'required',
          rpId: options.rpId,
        },
      })) as PublicKeyCredential | null;
      if (!assertion) return;

      const reponse = assertion.response as AuthenticatorAssertionResponse;
      const envoi = await fetch('/api/auth/empreinte', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'connexion',
          defiId: String(preparation.defiId ?? ''),
          reponse: {
            id: assertion.id,
            type: assertion.type,
            response: {
              clientDataJSON: octetsVersBase64url(reponse.clientDataJSON),
              authenticatorData: octetsVersBase64url(reponse.authenticatorData),
              signature: octetsVersBase64url(reponse.signature),
              userHandle: reponse.userHandle ? octetsVersBase64url(reponse.userHandle) : null,
            },
          },
        }),
      });
      const details = (await envoi.json().catch(() => ({}))) as { error?: string; role?: string };
      if (!envoi.ok) {
        if (!silencieux) {
          setMessage(
            details.error === 'origin_not_configured'
              ? 'La connexion biométrique n’est pas configurée sur ce domaine.'
              : details.error === 'device_pairing_required'
                ? 'Pour ajouter cet appareil, utilisez votre premier appareil déjà connecté afin de scanner le code QR. Si vous n’avez plus accès à aucun appareil déjà connecté, utilisez « Mot de passe oublié » : le nouveau mot de passe fermera les anciennes connexions.'
                : details.error === 'device_limit_reached'
                  ? 'Deux appareils sont déjà enregistrés. Déconnectez l’autre appareil dans Paramètres > Appareils avant d’en ajouter un nouveau. Si vous n’avez plus accès à aucun appareil, utilisez « Mot de passe oublié » pour réinitialiser l’accès.'
                  : 'Vérification biométrique non reconnue ou annulée.'
          );
        }
        return;
      }
      router.replace(routeApresConnexion(details.role));
      router.refresh();
    } catch {
      if (!silencieux) setMessage('Vérification biométrique non reconnue ou annulée.');
    } finally {
      setEnCours(false);
    }
  }

  if (!visible) return null;

  return (
    <>
      <button type="button" className="gl-fp" onClick={() => connecter()} disabled={enCours}>
        <Icon nom="fingerprint" taille={15} /> Se connecter avec l’empreinte ou le visage
      </button>
      {message && (
        <div className="xs faint mt8" role="status" style={{ textAlign: 'center' }}>
          {message}
        </div>
      )}
    </>
  );
}
