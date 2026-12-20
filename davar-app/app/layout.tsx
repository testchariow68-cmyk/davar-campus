import type { Metadata } from "next";
import { PaletteLoader } from "@/components/PaletteLoader";
import { Splash } from "@/components/Splash";
import { SessionHeartbeat } from "@/components/SessionHeartbeat";
import "./globals.css";
// Base de style du PROTOTYPE, chargée après : c'est elle qui porte la
// ressemblance à 100 % demandée par le propriétaire (voir prototype.css).
import "./prototype.css";

export const metadata: Metadata = {
  title: "Davar Académie Campus",
  description:
    "Votre campus numérique personnel : formations, exercices, évaluations, coach et assistant virtuel.",
  icons: [{ rel: "icon", url: "/campus-icon.svg", type: "image/svg+xml" }],
  appleWebApp: { title: "Davar Campus" },
  manifest: "/manifest.webmanifest",
};

/**
 * Amorce du thème — réglage du PROTOTYPE pour le Campus : le mode SOMBRE est
 * celui par défaut, et le choix de la personne est mémorisé (clé
 * `davar_theme`, la même que dans le prototype). Les routes publiques ne
 * reçoivent volontairement aucun attribut de thème.
 */
const themeScript = `(function(){try{var p=window.location.pathname;var pub=p==='/'||/^\/(?:connexion|inscription|transfert|reinitialiser|verification|verifier-email|auth|securite)(?:\/|$)/.test(p);var r=document.documentElement;if(pub){r.removeAttribute('data-theme');r.removeAttribute('data-palette');}else{var t=localStorage.getItem('davar_theme');if(t!=='light'&&t!=='dark')t='dark';r.dataset.theme=t;var pal=localStorage.getItem('davar_palette');if(pal)r.dataset.palette=pal;}}catch(e){document.documentElement.removeAttribute('data-theme');document.documentElement.removeAttribute('data-palette');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <Splash />
        <SessionHeartbeat />
        {/* La palette du propriétaire s'applique ici, sans requête base au rendu
            (la page d'accueil reste statique pour un simple visiteur). */}
        <PaletteLoader />
        {children}
      </body>
    </html>
  );
}
