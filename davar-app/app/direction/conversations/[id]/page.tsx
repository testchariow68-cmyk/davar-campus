import { notFound, redirect } from 'next/navigation';
import ConversationDetail from '@/components/direction/ConversationDetail';
import { sessionSection } from '@/lib/server/direction-access';
import { ficheConversation, messagesDeConversation } from '@/lib/server/echanges';
import { etudiantsAutorisesPourStaff, lireRoles } from '@/lib/server/equipe';
import { lireConfig, nomAssistant } from '@/lib/server/assistant';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversation — Direction' };

/** CONVERSATION (détail) — le fil d'un étudiant, avec la supervision de la réponse de l'assistant. */
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const proprietaire = await sessionSection('conversations');
  if (!proprietaire) redirect('/direction');

  const { id } = await params;
  const roles = proprietaire.reel.role === 'staff' ? await lireRoles(proprietaire.db, proprietaire.reel.id) : [];
  const support = roles.includes('support');
  const conversationEtudiante = roles.some((role) => role === 'coach' || role === 'correcteur');
  const supportUniquement = support && !roles.includes('manager') && !conversationEtudiante;
  const studentIds = proprietaire.reel.role === 'staff' && !roles.includes('manager') && conversationEtudiante
    ? await etudiantsAutorisesPourStaff(proprietaire.db, proprietaire.reel.id, roles)
    : undefined;
  const fil = await ficheConversation(proprietaire.db, id, {
    supportStaffId: support && !roles.includes('manager') ? proprietaire.reel.id : undefined,
    supportUniquement,
    exclureSupport: proprietaire.reel.role === 'staff' && !support && !roles.includes('manager'),
    studentIds,
  });
  if (!fil) notFound();
  const [messages, config] = await Promise.all([
    messagesDeConversation(proprietaire.db, id),
    lireConfig(proprietaire.db),
  ]);

  return (
    <ConversationDetail
      fil={{
        id: fil.id,
        etudiant: fil.etudiant,
        courriel: fil.courriel,
        formation: fil.formation,
        module: fil.module,
        mode: fil.mode,
        resolue: fil.resolue,
        iaValidee: fil.iaValidee,
      }}
      messages={messages.map((message) => ({
        id: message.id,
        auteur: message.auteur,
        texte: message.texte,
        atMs: message.atMs,
        valide: message.valide,
        fileKey: message.fileKey,
        fileName: message.fileName,
      }))}
      nomAssistant={nomAssistant(config)}
    />
  );
}
