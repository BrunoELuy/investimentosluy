import { createContext, useContext } from 'react';

export interface TourContextValue {
  startTour: (moduleId: string) => void;
  stopTour: () => void;
}

export const TourContext = createContext<TourContextValue | null>(null);

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error('useTour precisa estar dentro de <TourProvider>');
  return ctx;
}
