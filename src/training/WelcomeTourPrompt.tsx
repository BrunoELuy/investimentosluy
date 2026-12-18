import { useEffect } from 'react';
import { toast } from 'sonner';
import { markWelcomeOffered, readProgress } from './progress';
import { useTour } from './tourContext';

/** No primeiro acesso, oferece o tour de boas-vindas uma única vez (por usuário e aparelho). */
export function WelcomeTourPrompt({ userId }: { userId: string | undefined }) {
  const { startTour } = useTour();

  useEffect(() => {
    if (!userId) return;
    const progress = readProgress(userId);
    if (progress.welcomeOffered || Object.keys(progress.completed).length > 0) return;

    const timer = setTimeout(() => {
      markWelcomeOffered(userId);
      toast('Novo por aqui? 👋', {
        description: 'Faça um tour de 2 minutos para conhecer o sistema.',
        duration: 15000,
        action: { label: 'Fazer o tour', onClick: () => startTour('boas-vindas') },
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [userId, startTour]);

  return null;
}
