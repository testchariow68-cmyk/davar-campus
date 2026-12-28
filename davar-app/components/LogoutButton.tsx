'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function LogoutButton({
  className = 'btn btn-ghost',
  children = 'Se déconnecter',
  style,
}: {
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/connexion');
      router.refresh();
    }
  }

  return (
    <button type="button" className={className} style={style} onClick={() => void onClick()} disabled={busy}>
      {busy ? 'Déconnexion…' : children}
    </button>
  );
}
