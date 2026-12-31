"use client";

import { useEffect, useState } from "react";

const CLE_SPLASH_SESSION = "davar_splash_seen_v2";
let splashVuDansCeRuntime = false;

/**
 * Expérience d'ouverture — une seule fois par onglet.
 *
 * Les navigations du Worker peuvent remonter le layout racine (notamment dans
 * vinext). Sans garde, chaque changement de rubrique rejouait les quatre
 * secondes d'animation et donnait l'impression que le campus redémarrait. Le
 * marqueur de session est posé avant l'animation : il survit aux navigations
 * complètes du même onglet, sans devenir une préférence permanente.
 */
export function Splash() {
  const [off, setOff] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let dejaVu = splashVuDansCeRuntime;
    try {
      dejaVu = dejaVu || window.sessionStorage.getItem(CLE_SPLASH_SESSION) === "1";
      if (!dejaVu) window.sessionStorage.setItem(CLE_SPLASH_SESSION, "1");
    } catch {
      // Certains navigateurs bloquent le stockage : le garde en mémoire couvre
      // tout de même une navigation cliente dans le même document.
    }
    splashVuDansCeRuntime = true;

    if (dejaVu) {
      setGone(true);
      return;
    }

    const t0 = Date.now();
    let done = false;
    let sortie: ReturnType<typeof setTimeout> | undefined;
    let disparition: ReturnType<typeof setTimeout> | undefined;

    const hide = () => {
      if (done) return;
      done = true;
      const wait = Math.max(0, 4000 - (Date.now() - t0));
      sortie = setTimeout(() => {
        setOff(true);
        disparition = setTimeout(() => setGone(true), 900);
      }, wait);
    };

    // En navigation initiale, React peut monter après l'événement load. Traiter
    // aussi l'état déjà chargé évite de laisser un écran vide jusqu'au garde-fou.
    if (document.readyState === "complete") hide();
    else window.addEventListener("load", hide);
    const safety = setTimeout(hide, 8000);

    return () => {
      window.removeEventListener("load", hide);
      clearTimeout(safety);
      if (sortie) clearTimeout(sortie);
      if (disparition) clearTimeout(disparition);
    };
  }, []);

  if (gone) return null;
  return (
    <div className={`splash-shell${off ? " is-off" : ""}`}>
      <div className="splash-visual">
        <div className="splash-halo" aria-hidden="true" />
        <img className="splash-logo" src="/campus-splash.svg" alt="DAVAR ACADÉMIE CAMPUS" />
        <div className="splash-progress" aria-hidden="true">
          <i />
        </div>
      </div>
      <style>{`
        @keyframes sp-halo{0%,100%{transform:translate(-50%,-50%) scale(.92);opacity:.65}50%{transform:translate(-50%,-50%) scale(1.18);opacity:1}}
        @keyframes sp-logo{to{opacity:1;transform:scale(1)}}
        @keyframes sp-fill{to{transform:scaleX(1)}}
      `}</style>
    </div>
  );
}
