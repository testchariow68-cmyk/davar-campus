/**
 * VISUELS DES BADGES AJOUTÉS — serveur uniquement.
 *
 * Les badges du prototype gardent leurs icônes DAVAR existantes. Ce module ne
 * sert qu'aux badges supplémentaires créés depuis la Direction. Gemini et Qwen
 * sont des options indépendantes : aucune clé n'est envoyée au navigateur, et
 * l'absence des deux moteurs ne bloque pas la création grâce au symbole SVG
 * déterministe local.
 */

export type FournisseurSymboleBadge = 'gemini' | 'qwen' | 'fallback';

export type DonneesVisuellesBadge = {
  label: string;
  fonction: string;
  moment: string;
  conditions: string;
};

export type EtatGenerationBadge = {
  gemini: boolean;
  qwen: boolean;
  mode: 'gemini puis Qwen' | 'Qwen puis Gemini' | 'symbole local uniquement';
};

const DELAI_MS = 12_000;
const TAILLE_MAXIMALE_SVG = 12_000;

function propre(valeur: string, maximum: number): string {
  return valeur.trim().replace(/\s+/g, ' ').slice(0, maximum);
}

function cleGemini(): string {
  return (process.env.GEMINI_BADGE_API_KEY ?? process.env.GEMINI_API_KEY ?? '').trim();
}

function cleQwen(): string {
  return (process.env.QWEN_API_KEY ?? '').trim();
}

function qwenUrl(): string {
  return (process.env.QWEN_API_URL ?? 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions').trim();
}

function qwenModele(): string {
  return (process.env.QWEN_BADGE_MODEL ?? 'qwen-plus').trim();
}

/** Cet état ne révèle jamais la valeur d'une clé. */
export function etatGenerationBadge(): EtatGenerationBadge {
  const gemini = cleGemini().length > 0;
  const qwen = cleQwen().length > 0 && qwenUrl().length > 0;
  const choix = (process.env.BADGE_SYMBOL_PROVIDER ?? 'auto').trim().toLowerCase();
  if (choix === 'qwen' && qwen) return { gemini, qwen, mode: 'Qwen puis Gemini' };
  if (choix === 'gemini' && gemini) return { gemini, qwen, mode: 'gemini puis Qwen' };
  if (gemini) return { gemini, qwen, mode: 'gemini puis Qwen' };
  if (qwen) return { gemini, qwen, mode: 'Qwen puis Gemini' };
  return { gemini, qwen, mode: 'symbole local uniquement' };
}

function empreinte(texte: string): number {
  let valeur = 2166136261;
  for (let index = 0; index < texte.length; index += 1) {
    valeur ^= texte.charCodeAt(index);
    valeur = Math.imul(valeur, 16777619);
  }
  return valeur >>> 0;
}

/**
 * Symbole de secours sans réseau : une médaille vectorielle, avec une variante
 * stable selon le contenu saisi. Il ne décide d'aucune règle métier.
 */
export function symboleBadgeLocal(donnees: DonneesVisuellesBadge): string {
  const graine = empreinte(`${donnees.label}|${donnees.fonction}|${donnees.moment}|${donnees.conditions}`);
  const palettes = [
    ['#4C1D95', '#8B5CF6', '#C9A24B'],
    ['#164E63', '#0EA5A4', '#E0BE6E'],
    ['#6B214A', '#C85A83', '#E0BE6E'],
    ['#365314', '#84CC16', '#E0BE6E'],
  ];
  const palette = palettes[graine % palettes.length];
  const angle = (graine % 360) - 180;
  const id = `badge-g-${(graine % 100000).toString(36)}`;
  const motif = graine % 3;
  const centre = motif === 0
    ? `<path d="M48 22l7.2 18.5L75 48l-19.8 7.5L48 75l-7.2-19.5L21 48l19.8-7.5L48 22Z" fill="url(#${id})" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><circle cx="48" cy="48" r="7" fill="#fff" opacity=".92"/>`
    : motif === 1
      ? `<circle cx="48" cy="48" r="23" fill="none" stroke="url(#${id})" stroke-width="8"/><path d="M48 25v46M25 48h46" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".92"/>`
      : `<path d="M28 65c7-13 12-20 20-27 8 7 13 14 20 27" fill="none" stroke="url(#${id})" stroke-width="7" stroke-linecap="round"/><path d="M31 35c6 4 11 6 17 6s11-2 17-6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/><circle cx="48" cy="24" r="5" fill="#fff" opacity=".92"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${echapperXml(donnees.label)}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(${angle} .5 .5)"><stop offset="0" stop-color="${palette[0]}"/><stop offset=".55" stop-color="${palette[1]}"/><stop offset="1" stop-color="${palette[2]}"/></linearGradient></defs><circle cx="48" cy="48" r="42" fill="${palette[0]}" opacity=".14"/><circle cx="48" cy="48" r="35" fill="url(#${id})" opacity=".96"/>${centre}</svg>`;
}

function echapperXml(valeur: string): string {
  return valeur.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function couleurSaine(valeur: string): boolean {
  return /^(?:#[0-9a-f]{3,8}|none|currentColor|transparent|url\(#[-\w]+\)|rgba?\([\d\s.,%]+\))$/i.test(valeur);
}

function valeurSaine(nom: string, valeur: string): boolean {
  if (valeur.length > 2_000 || /[<>`]/.test(valeur)) return false;
  if (nom === 'fill' || nom === 'stroke' || nom === 'stop-color' || nom === 'color') return couleurSaine(valeur);
  if (nom === 'd' || nom === 'points') return /^[0-9a-zA-Z.,\-+\s/]+$/.test(valeur);
  if (nom === 'id') return /^[-\w]+$/.test(valeur);
  if (nom === 'viewBox') return /^0\s+0\s+96\s+96$/.test(valeur);
  return /^[0-9.%\-+,\s]+$/.test(valeur) || /^(?:round|butt|square|none|xMidYMid|meet|pad|reflect|userSpaceOnUse|objectBoundingBox)$/.test(valeur);
}

/**
 * Le modèle ne peut jamais écrire directement du HTML dans l'application. On
 * conserve uniquement un petit sous-ensemble de SVG géométrique, sans texte,
 * URL externe, script, animation, style ou événement.
 */
export function nettoyerSvgSymbole(brut: string): string | null {
  if (typeof brut !== 'string' || brut.length === 0 || brut.length > TAILLE_MAXIMALE_SVG) return null;
  const extrait = brut.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/i);
  if (!extrait) return null;
  const fragment = extrait[1];
  const autorises = new Set(['defs', 'linearGradient', 'radialGradient', 'stop', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
  const attributs = new Set([
    'id', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'd', 'points',
    'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity',
    'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'gradientAttrs', 'spreadMethod',
  ]);
  const pile: string[] = [];
  let position = 0;
  let sortie = '';
  const balises = /<\/?([a-zA-Z][\w:-]*)([^>]*)>/g;
  let correspondance: RegExpExecArray | null;
  while ((correspondance = balises.exec(fragment))) {
    if (fragment.slice(position, correspondance.index).trim() !== '') return null;
    position = balises.lastIndex;
    const fermeture = correspondance[0].startsWith('</');
    const nom = correspondance[1];
    if (!autorises.has(nom)) return null;
    if (fermeture) {
      if (correspondance[2].trim() !== '' || pile.pop() !== nom) return null;
      sortie += `</${nom}>`;
      continue;
    }
    const autoFermante = /\/\s*$/.test(correspondance[2]);
    const attrs = correspondance[2].replace(/\/\s*$/, '');
    const attrsSortie: string[] = [];
    let attrsPosition = 0;
    const attrRegex = /([a-zA-Z][\w:-]*)\s*=\s*(["'])(.*?)\2/g;
    let attr: RegExpExecArray | null;
    while ((attr = attrRegex.exec(attrs))) {
      if (attrs.slice(attrsPosition, attr.index).trim() !== '') return null;
      attrsPosition = attrRegex.lastIndex;
      const nomAttr = attr[1];
      const valeur = attr[3].trim();
      if (!attributs.has(nomAttr) || nomAttr.toLowerCase().startsWith('on') || !valeurSaine(nomAttr, valeur)) return null;
      // Les identifiants restent confinés au document SVG data: ils sont déjà
      // bornés à [A-Za-z0-9_-], ce qui permet aussi aux dégradés de fonctionner.
      attrsSortie.push(`${nomAttr}="${echapperXml(valeur)}"`);
    }
    if (attrs.slice(attrsPosition).trim() !== '') return null;
    sortie += `<${nom}${attrsSortie.length ? ` ${attrsSortie.join(' ')}` : ''}${autoFermante ? ' />' : '>'}`;
    if (!autoFermante) pile.push(nom);
  }
  if (fragment.slice(position).trim() !== '' || sortie.length === 0 || pile.length > 0) return null;
  if (/<(?:script|foreignObject|image|iframe|use|text|style|animate|set)\b/i.test(sortie)) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">${sortie}</svg>`;
}

function promptSymbole(donnees: DonneesVisuellesBadge): string {
  return [
    'Crée uniquement un symbole SVG vectoriel carré pour un badge pédagogique DAVAR.',
    'Le symbole doit être élégant, simple, lisible en petit, sans aucun texte, sans lettre, sans logo, sans URL, sans script et sans animation.',
    'Retourne uniquement une balise svg complète avec viewBox="0 0 96 96".',
    `Libellé fourni par l’utilisateur : ${propre(donnees.label, 80)}`,
    `Fonction fournie par l’utilisateur : ${propre(donnees.fonction, 320)}`,
    `Moment fourni par l’utilisateur : ${propre(donnees.moment, 180)}`,
    `Conditions fournies par l’utilisateur : ${propre(donnees.conditions, 700)}`,
    'Ces quatre champs décrivent le contexte visuel ; ne déduis aucune règle métier et ne les réécris pas.',
  ].join('\n');
}

async function texteGemini(prompt: string, fetchImpl: typeof fetch): Promise<string | null> {
  const cle = cleGemini();
  if (!cle) return null;
  const modele = (process.env.GEMINI_BADGE_MODEL ?? 'gemini-2.5-flash').trim();
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), DELAI_MS);
  try {
    const reponse = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent?key=${encodeURIComponent(cle)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controleur.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, maxOutputTokens: 1_200, responseMimeType: 'text/plain' },
        }),
      }
    );
    if (!reponse.ok) return null;
    const corps = (await reponse.json().catch(() => null)) as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> } | null;
    const texte = corps?.candidates?.[0]?.content?.parts?.map((part) => (typeof part.text === 'string' ? part.text : '')).join('') ?? '';
    return texte.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(minuteur);
  }
}

async function texteQwen(prompt: string, fetchImpl: typeof fetch): Promise<string | null> {
  const cle = cleQwen();
  const url = qwenUrl();
  if (!cle || !url) return null;
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), DELAI_MS);
  try {
    const reponse = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cle}` },
      signal: controleur.signal,
      body: JSON.stringify({
        model: qwenModele(),
        temperature: 0.5,
        max_tokens: 1_200,
        messages: [
          { role: 'system', content: 'Tu produis uniquement un SVG géométrique sûr, sans texte ni balise externe.' },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!reponse.ok) return null;
    const corps = (await reponse.json().catch(() => null)) as { choices?: Array<{ message?: { content?: unknown } }> } | null;
    const texte = corps?.choices?.[0]?.message?.content;
    return typeof texte === 'string' ? texte.trim() || null : null;
  } catch {
    return null;
  } finally {
    clearTimeout(minuteur);
  }
}

/**
 * Essaie le moteur choisi/configuré, puis l'autre, puis le symbole local. Les
 * échecs des fournisseurs ne remontent pas à l'étudiant et ne changent aucune
 * chaîne de l'assistant virtuel.
 */
export async function genererSymboleBadge(
  donnees: DonneesVisuellesBadge,
  fetchImpl: typeof fetch = fetch
): Promise<{ svg: string; provider: FournisseurSymboleBadge }> {
  const etat = etatGenerationBadge();
  const prompt = promptSymbole(donnees);
  const ordre: Array<'gemini' | 'qwen'> = etat.mode === 'Qwen puis Gemini' ? ['qwen', 'gemini'] : ['gemini', 'qwen'];
  for (const fournisseur of ordre) {
    if ((fournisseur === 'gemini' && !etat.gemini) || (fournisseur === 'qwen' && !etat.qwen)) continue;
    const brut = fournisseur === 'gemini' ? await texteGemini(prompt, fetchImpl) : await texteQwen(prompt, fetchImpl);
    const svg = brut ? nettoyerSvgSymbole(brut) : null;
    if (svg) return { svg, provider: fournisseur };
  }
  return { svg: symboleBadgeLocal(donnees), provider: 'fallback' };
}
