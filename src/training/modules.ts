import {
  Rocket,
} from 'lucide-react';
import type { TrainingCategory, TrainingModule } from './types';

export const CATEGORY_LABEL: Record<TrainingCategory, string> = {
  'primeiros-passos': 'Primeiros passos',
  carteira: 'Montando a carteira',
  analise: 'Analisando os resultados',
  ferramentas: 'Ferramentas',
};

export const TRAINING_MODULES: TrainingModule[] = [
  {
    id: 'boas-vindas',
    title: 'Conhecendo o InvestTracker',
    summary: 'Um passeio rápido pelo painel, pelo menu e pelos atalhos do sistema.',
    category: 'primeiros-passos',
    icon: Rocket,
    minutes: 2,
    steps: [
      {
        route: '/',
        title: 'Bem-vindo ao InvestTracker 👋',
        description:
          'Aqui você acompanha renda fixa (CDB, LCA, Tesouro) e ações num só lugar, com IR e IOF calculados automaticamente.<br><br>Vamos dar uma volta rápida. Use <b>Próximo</b> ou as setas do teclado.',
      },
      {
        route: '/',
        target: 'dashboard-summary',
        title: 'Resumo da carteira',
        description:
          '<b>Total investido</b> é o que saiu do seu bolso. <b>Rendimento líquido</b> já desconta IR e IOF, ou seja, é o que você realmente levaria para casa se resgatasse hoje.',
      },
      {
        route: '/',
        target: 'dashboard-shortcuts',
        title: 'Atalhos',
        description: 'Os cartões levam direto para as áreas mais usadas: investimentos, gráficos, objetivos, calculador e importação da B3.',
      },
      {
        route: '/',
        target: 'nav-menu',
        desktopOnly: true,
        side: 'right',
        title: 'Menu principal',
        description: 'Todas as áreas do sistema ficam aqui. O menu pode ser recolhido para mostrar só os ícones.',
      },
      {
        route: '/',
        target: 'sidebar-trigger',
        title: 'Abrir e fechar o menu',
        description:
          'No celular o menu fica escondido: toque neste botão para abri-lo. No computador, ele recolhe o menu lateral.',
      },
      {
        route: '/',
        target: 'online-status',
        title: 'Funciona offline',
        description:
          'Este ícone mostra se você está conectado. Sem internet você continua consultando a carteira; as alterações sincronizam quando a conexão volta.',
      },
      {
        route: '/',
        target: 'theme-toggle',
        title: 'Tema claro ou escuro',
        description: 'Alterne entre tema claro e escuro quando quiser.',
      },
      {
        route: '/',
        target: 'help-button',
        title: 'Treinamentos sempre à mão',
        description:
          'Este botão abre a página de <b>Treinamentos</b>. Volte lá para aprender a cadastrar investimentos, importar da B3, analisar gráficos e usar o calculador.',
      },
    ],
  },
];

export function getTrainingModule(id: string) {
  return TRAINING_MODULES.find(m => m.id === id);
}
