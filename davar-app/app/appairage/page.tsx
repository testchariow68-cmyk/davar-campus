import { AppairageAppareil } from '@/components/AppairageAppareil';

export const metadata = { title: 'Ajouter un appareil — Davar Académie Campus' };
export const dynamic = 'force-dynamic';

export default async function AppairagePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[]; mode?: string | string[] }>;
}) {
  const params = await searchParams;
  const code = typeof params.code === 'string' ? params.code : '';
  const mode = typeof params.mode === 'string' && ['autoriser', 'ordinateur'].includes(params.mode)
    ? params.mode as 'autoriser' | 'ordinateur'
    : code
      ? 'nouvel-appareil'
      : 'ordinateur';
  return (
    <div className="login-glass pairing-public-page">
      <div className="lg-bloc">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="lg-anneau" src="/campus-anneau.svg" alt="DAVAR ACADÉMIE CAMPUS" />
      </div>
      <div className="gcard">
        <AppairageAppareil code={code} mode={mode} />
      </div>
      <div className="lg-pied">
        <div className="gl-foot">© 2026 Davar Académie — Abidjan, Côte d’Ivoire</div>
      </div>
    </div>
  );
}
