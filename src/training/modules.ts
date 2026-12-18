import {
  Landmark,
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
  {
    id: 'renda-fixa',
    title: 'Cadastrar CDB, LCA ou Tesouro',
    summary: 'Passo a passo para lançar um investimento de renda fixa e entender cada campo.',
    category: 'carteira',
    icon: Landmark,
    minutes: 3,
    steps: [
      {
        route: '/investments',
        target: 'inv-new-button',
        waitFor: 'click',
        title: 'Novo investimento',
        description: 'Todo investimento começa por aqui.',
        instruction: 'Clique em <b>Novo Investimento</b> para continuar.',
      },
      {
        target: 'form-type',
        title: 'Tipo de investimento',
        description:
          '<b>CDB</b>: tem IR regressivo (22,5% até 6 meses, caindo até 15% após 2 anos).<br><b>LCA</b>: isenta de IR para pessoa física.<br><b>Tesouro Direto</b>: título público, também com IR regressivo.<br><br>Para resgates com menos de 30 dias também incide IOF, e o sistema calcula isso sozinho.',
      },
      {
        target: 'form-institution',
        title: 'Instituição e nome',
        description:
          'Informe o banco ou corretora e um nome fácil de reconhecer, como <i>"CDB 110% CDI Inter"</i>. Esses dados aparecem nos cartões e relatórios.',
      },
      {
        target: 'form-value',
        title: 'Valor investido',
        description: 'O valor aplicado no dia da compra. Aportes posteriores podem ser lançados depois, na tela do próprio investimento.',
      },
      {
        target: 'form-rate',
        title: 'Rentabilidade',
        description:
          '<b>% do CDI</b>: ex. 110 para 110% do CDI.<br><b>Selic +</b>: ex. 0,10 para Selic + 0,10% a.a.<br><b>IPCA +</b>: ex. 6 para IPCA + 6%.<br><b>Prefixado</b>: a taxa anual fechada.<br><br>O CDI, a Selic e o IPCA são atualizados automaticamente pelo Banco Central sempre que você abre o app com internet.',
      },
      {
        target: 'form-dates',
        title: 'Datas',
        description:
          'A <b>data de aplicação</b> define a alíquota de IR (quanto mais tempo, menos imposto). O <b>vencimento</b> é usado para avisos e para projetar o valor final. No Tesouro, use os botões de ano para preencher rápido.',
      },
      {
        target: 'form-submit',
        title: 'Salvar',
        description:
          'Revise e clique em <b>Criar Investimento</b>. Ele vai aparecer na lista com rendimento bruto, líquido e o IR estimado.<br><br>Dica: se você tem muitos títulos, a <b>Importação B3</b> cadastra tudo de uma vez.',
      },
    ],
  },
];

export function getTrainingModule(id: string) {
  return TRAINING_MODULES.find(m => m.id === id);
}
