import { useCallback, useSyncExternalStore } from 'react';

/**
 * Progresso dos treinamentos, guardado no próprio aparelho (localStorage), por usuário.
 * Não precisa de tabela no banco: perder o progresso só faz o usuário rever um tour.
 */
interface TrainingProgress {
  completed: Record<string, string>; // moduleId -> ISO date
  welcomeOffered?: boolean;
}

const EMPTY: TrainingProgress = { completed: {} };
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; value: TrainingProgress }>();

const keyFor = (userId: string | undefined) => `investtracker:training:${userId ?? 'anon'}`;

export function readProgress(userId: string | undefined): TrainingProgress {
  const key = keyFor(userId);
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    /* localStorage indisponível (modo privado etc.) */
  }
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value;
  let value = EMPTY;
  try {
    if (raw) value = { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    value = EMPTY;
  }
  cache.set(key, { raw, value });
  return value;
}

function writeProgress(userId: string | undefined, next: TrainingProgress) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    /* ignora */
  }
  listeners.forEach(l => l());
}

export function markTrainingCompleted(userId: string | undefined, moduleId: string) {
  const current = readProgress(userId);
  writeProgress(userId, {
    ...current,
    completed: { ...current.completed, [moduleId]: new Date().toISOString() },
  });
}

export function markWelcomeOffered(userId: string | undefined) {
  writeProgress(userId, { ...readProgress(userId), welcomeOffered: true });
}

export function resetTrainingProgress(userId: string | undefined) {
  writeProgress(userId, { ...EMPTY, welcomeOffered: true });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith('investtracker:training:')) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useTrainingProgress(userId: string | undefined) {
  const getSnapshot = useCallback(() => readProgress(userId), [userId]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
