import type { LucideIcon } from 'lucide-react';

/**
 * Um passo de treinamento guiado.
 *
 * `target` é o valor de um atributo `data-tour` na tela (ex.: "inv-new-button").
 * Sem `target`, a caixa de texto aparece centralizada, sem destacar nada.
 */
export interface TrainingStep {
  /** Rota em que o passo acontece. O tour navega sozinho quando o usuário clica em "Próximo". */
  route?: string;
  /** Valor do atributo data-tour do elemento a destacar. */
  target?: string;
  title: string;
  /** Texto explicativo. Aceita HTML simples (<b>, <br>, <ul>). */
  description: string;
  /**
   * Passo interativo: o tour espera o usuário fazer a ação no elemento destacado
   * (ex.: clicar no botão) em vez de mostrar o botão "Próximo".
   */
  waitFor?: 'click';
  /** Filtro opcional para o clique: só avança se o clique acontecer dentro deste seletor. */
  waitForSelector?: string;
  /**
   * Com waitForSelector: bloqueia cliques no elemento destacado fora do seletor e mostra este aviso.
   * Sem ele, os outros cliques funcionam normalmente (ex.: digitar nos campos antes de clicar em Adicionar).
   */
  wrongClickHint?: string;
  /** Texto curto de instrução exibido quando o passo espera uma ação. */
  instruction?: string;
  /** Mostrar só no desktop (ex.: itens do menu lateral, que no celular ficam escondidos). */
  desktopOnly?: boolean;
  /** Mostrar só no celular. */
  mobileOnly?: boolean;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export type TrainingCategory = 'primeiros-passos' | 'carteira' | 'analise' | 'ferramentas';

export interface TrainingModule {
  id: string;
  title: string;
  summary: string;
  category: TrainingCategory;
  icon: LucideIcon;
  /** Duração estimada em minutos. */
  minutes: number;
  /** Pré-requisito explicado ao usuário (ex.: "precisa ter ao menos uma ação cadastrada"). */
  requires?: 'stock';
  steps: TrainingStep[];
}
