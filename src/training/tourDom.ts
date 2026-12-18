export const tourSelector = (target: string) => `[data-tour="${target}"]`;

/** Verdadeiro se o clique/foco aconteceu na caixa ou no fundo do tour (os diálogos usam para não fecharem). */
export function isTourElement(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('.driver-popover, .driver-overlay');
}
