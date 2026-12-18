import {
  BarChart3,
  Calculator,
  Coins,
  FileSpreadsheet,
  FileText,
  Landmark,
  LineChart,
  Rocket,
  Scale,
  Target,
  TrendingUp,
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
  {
    id: 'acoes',
    title: 'Cadastrar ações',
    summary: 'Como lançar uma ação com ticker, quantidade e preço médio para acompanhar a cotação.',
    category: 'carteira',
    icon: TrendingUp,
    minutes: 2,
    steps: [
      {
        route: '/investments',
        target: 'inv-new-button',
        waitFor: 'click',
        title: 'Ações também começam aqui',
        description: 'Ações usam o mesmo formulário dos outros investimentos.',
        instruction: 'Clique em <b>Novo Investimento</b>.',
      },
      {
        target: 'form-type',
        title: 'Escolha "Ação"',
        description:
          'Abra a lista e selecione <b>Ação</b>. O formulário muda: somem taxa e vencimento e aparecem ticker e quantidade.<br><br>Depois de escolher, clique em <b>Próximo</b>.',
      },
      {
        target: 'form-ticker',
        title: 'Ticker',
        description:
          'O código negociado na B3, como <b>PETR4</b> ou <b>BBSE3</b>. É com ele que o sistema busca a cotação em tempo real e os proventos futuros.',
      },
      {
        target: 'form-value',
        title: 'Valor total e quantidade',
        description:
          'Informe o <b>valor total investido</b> e a <b>quantidade de papéis</b>. O preço médio é calculado automaticamente (valor ÷ quantidade).',
      },
      {
        target: 'form-submit',
        title: 'Pronto',
        description:
          'Salve e a ação aparece na lista com a cotação do dia e o ganho/perda. Novas compras e vendas são registradas como <b>aportes</b> na tela da ação; veja o treinamento <i>"Acompanhar uma ação"</i>.',
      },
    ],
  },
  {
    id: 'acompanhar-acao',
    title: 'Acompanhar uma ação',
    summary: 'Cotação, preço médio, aportes e sua tese de investimento na tela da ação.',
    category: 'carteira',
    icon: LineChart,
    minutes: 3,
    requires: 'stock',
    steps: [
      {
        route: '/investments',
        target: 'inv-list',
        waitFor: 'click',
        waitForSelector: '[data-investment-type="ACAO"]',
        wrongClickHint: 'Esse não é uma ação. Toque em um cartão com a borda roxa.',
        title: 'Abra uma ação',
        description: 'As ações aparecem com a borda roxa na lista.',
        instruction: 'Toque em uma <b>ação</b> para abrir os detalhes.',
      },
      {
        target: 'stock-quote',
        title: 'Cotação em tempo real',
        description:
          '<b>Preço atual</b> e <b>variação do dia</b> vêm da bolsa (atualizam a cada 3 minutos no pregão). <b>Valor de mercado</b> é preço × quantidade, e <b>Ganho/Perda total</b> compara com o que você pagou.',
      },
      {
        target: 'stock-summary',
        title: 'Quantidade e preço médio',
        description:
          'O <b>preço médio</b> é o custo de cada papel considerando todas as compras. Se a cotação estiver acima dele, você está no lucro.',
      },
      {
        target: 'stock-aportes',
        title: 'Aportes (compras e vendas)',
        description:
          'Use <b>Novo aporte</b> para registrar cada compra. A quantidade e o preço médio são recalculados.<br><br>Aportes feitos <b>antes da data-com</b> entram no cálculo dos próximos proventos.',
      },
      {
        target: 'stock-thesis',
        title: 'Minha tese',
        description:
          'Anote por que comprou: preço-teto, indicadores, quando venderia. Reler a tese antes de decidir evita decisões no impulso.',
      },
    ],
  },
  {
    id: 'importar-b3',
    title: 'Importar da B3',
    summary: 'Traga posições, negociações e proventos direto do extrato da Área do Investidor.',
    category: 'carteira',
    icon: FileSpreadsheet,
    minutes: 4,
    steps: [
      {
        route: '/import-b3',
        title: 'Por que importar?',
        description:
          'A B3 registra tudo o que está em seu CPF: ações, títulos de renda fixa, Tesouro e proventos. Importando o extrato, você evita digitar um a um e confere se a carteira do app bate com a oficial.',
      },
      {
        route: '/import-b3',
        target: 'b3-guide',
        title: 'Baixando o arquivo na B3',
        description:
          '1. Entre em <b>investidor.b3.com.br</b>.<br>2. Vá em <b>Extratos</b>.<br>3. Escolha <b>Movimentação</b> (recomendado: traz compras, vendas e proventos) ou <b>Posição</b>.<br>4. Filtre o período e clique em <b>Exportar → Excel</b>.<br><br>Envie o arquivo original, sem renomear colunas nem apagar linhas.',
      },
      {
        route: '/import-b3',
        target: 'b3-upload',
        title: 'Enviar o arquivo',
        description:
          'Selecione o .xlsx ou .csv. O sistema detecta sozinho o tipo de relatório e valida as colunas antes de fazer qualquer alteração.',
      },
      {
        route: '/import-b3',
        title: 'O que acontece depois',
        description:
          '<b>Extrato de Movimentação</b>: aparece uma prévia em abas (Renda Fixa, Ações e Proventos). Revise, ajuste taxas que a B3 não informa e clique em <b>Confirmar e Salvar Tudo</b>.<br><br><b>Posição</b>: aparece uma tabela de conciliação comparando o que a B3 diz com o que está no app, destacando diferenças para você corrigir.',
      },
      {
        route: '/import-b3',
        target: 'b3-dividends',
        title: 'Proventos importados',
        description: 'Dividendos e JCP recebidos ficam listados aqui e alimentam o gráfico de proventos.',
      },
      {
        route: '/import-b3',
        target: 'b3-history',
        title: 'Histórico de importações',
        description: 'Cada arquivo enviado fica registrado com data e quantidade de divergências. Importe todo mês para manter a carteira em dia.',
      },
    ],
  },
  {
    id: 'graficos',
    title: 'Como analisar os gráficos',
    summary: 'Leia a distribuição da carteira, a performance de cada ativo e a evolução mês a mês.',
    category: 'analise',
    icon: BarChart3,
    minutes: 4,
    steps: [
      {
        route: '/charts',
        title: 'Para que servem os gráficos',
        description:
          'Eles respondem três perguntas: <b>onde está meu dinheiro?</b> (distribuição), <b>quem está rendendo melhor?</b> (performance) e <b>estou crescendo?</b> (evolução).',
      },
      {
        route: '/charts',
        target: 'chart-type',
        title: 'Distribuição por tipo',
        description:
          'Mostra quanto da carteira está em CDB, LCA, Tesouro e Ações. Passe o dedo ou o mouse em cada fatia para ver o valor.<br><br><b>Como usar:</b> compare com o seu plano. Se queria 20% em ações e está com 40%, é sinal de rebalancear.',
      },
      {
        route: '/charts',
        target: 'chart-institution',
        title: 'Distribuição por instituição',
        description:
          'Quanto está em cada banco/corretora.<br><br><b>Atenção ao FGC:</b> CDB e LCA são garantidos até <b>R$ 250 mil por CPF por instituição</b>. Se uma fatia passar disso, considere diversificar.',
      },
      {
        route: '/charts',
        target: 'chart-performance',
        title: 'Performance por investimento',
        description:
          'Cada barra é um investimento: a primeira cor é o rendimento <b>bruto</b>, a segunda o <b>líquido</b> (após IR/IOF).<br><br><b>Como usar:</b> compare pelo líquido. Uma LCA com barra bruta menor pode render mais que um CDB, porque é isenta. Lembre que investimentos mais antigos naturalmente acumulam mais %.',
      },
      {
        route: '/charts',
        target: 'chart-evolution',
        title: 'Evolução da carteira',
        description:
          'Valor da carteira nos últimos 12 meses, bruto e líquido.<br><br><b>Como usar:</b> uma linha subindo de forma constante é sinal de juros compostos funcionando. Degraus representam novos aportes. A distância entre as linhas é o imposto que seria pago no resgate.',
      },
      {
        route: '/charts',
        target: 'chart-dividends',
        title: 'Proventos recebidos',
        description:
          'Dividendos e JCP recebidos por mês (aparece quando há proventos importados da B3). Use as setas para trocar o ano e veja se sua renda passiva está crescendo.',
      },
      {
        route: '/charts',
        target: 'chart-future-dividends',
        title: 'Proventos a receber',
        description:
          'Proventos já anunciados pelas empresas das suas ações, com a quantidade que você tinha na data-com. É uma boa previsão do que vai cair na conta nos próximos meses.',
      },
    ],
  },
  {
    id: 'simulador',
    title: 'Usar o Simulador',
    summary: 'Simule quanto um CDB, LCA ou Tesouro vai render até o vencimento, já com IR.',
    category: 'ferramentas',
    icon: Calculator,
    minutes: 3,
    steps: [
      {
        route: '/calculator',
        target: 'calc-tab-simulator',
        title: 'Simulador',
        description: 'O calculador tem duas ferramentas. Vamos começar pelo <b>Simulador</b>, que projeta um investimento.',
      },
      {
        route: '/calculator',
        target: 'sim-rates',
        title: 'Taxas atuais',
        description: 'CDI, Selic e IPCA atualizados automaticamente. As simulações usam esses valores como base.',
      },
      {
        route: '/calculator',
        target: 'sim-type',
        title: 'Tipo de investimento',
        description: 'Escolha CDB, LCA ou Tesouro. A LCA é isenta de IR, então o resultado muda bastante.',
      },
      {
        route: '/calculator',
        target: 'sim-inputs',
        title: 'Valor e rentabilidade',
        description: 'Digite quanto vai investir e a taxa oferecida (ex.: 110% do CDI, ou IPCA + 6%).',
      },
      {
        route: '/calculator',
        target: 'sim-period',
        title: 'Período',
        description: 'Use os atalhos (6 meses, 1, 2, 3 ou 5 anos), escolha um ano-alvo ou informe uma data de vencimento.',
      },
      {
        route: '/calculator',
        target: 'sim-results',
        title: 'Resultado',
        description:
          '<b>Valor líquido final</b>: o que você recebe no vencimento.<br><b>Rendimento bruto</b> e o <b>IR</b> descontado (com a alíquota conforme o prazo).<br><br>Dica: compare prazos. Passar de 2 anos reduz o IR para 15%.',
      },
      {
        route: '/calculator',
        target: 'sim-chart',
        title: 'Gráfico da projeção',
        description: 'Mostra o crescimento mês a mês. A curva fica mais inclinada com o tempo: são os juros compostos.',
      },
    ],
  },
  {
    id: 'comparador',
    title: 'Usar o Comparador de Taxas',
    summary: 'Descubra qual oferta rende mais no líquido: CDB x LCA x Tesouro, lado a lado.',
    category: 'ferramentas',
    icon: Scale,
    minutes: 3,
    steps: [
      {
        route: '/calculator',
        target: 'calc-tab-comparator',
        waitFor: 'click',
        title: 'Comparador de Taxas',
        description: 'Útil quando o banco oferece várias opções e você quer saber qual realmente rende mais.',
        instruction: 'Clique na aba <b>Comparador de Taxas</b>.',
      },
      {
        target: 'cmp-config',
        title: 'Valor e prazo',
        description: 'Defina quanto vai investir e por quanto tempo. Todas as opções serão comparadas nas mesmas condições.',
      },
      {
        target: 'cmp-add',
        waitFor: 'click',
        waitForSelector: '[data-tour="cmp-add-button"]',
        title: 'Adicionar opções',
        description:
          'Dê um nome, escolha o tipo (CDB, LCA, Tesouro), o indexador e a taxa. Coloque quantas opções quiser.<br><br>Exemplo clássico: <i>CDB 110% CDI</i> x <i>LCA 90% CDI</i>.',
        instruction: 'Preencha uma opção e clique em <b>Adicionar</b>.',
      },
      {
        target: 'cmp-results',
        title: 'Resultado da comparação',
        description:
          'A tabela ordena pelo <b>rendimento líquido</b> e mostra o IR de cada opção. Com duas ou mais opções, o troféu marca a vencedora e aparece quanto ela rende a mais.<br><br>Por que o líquido? Porque uma taxa bruta maior pode perder para uma isenta depois do imposto.',
      },
    ],
  },
  {
    id: 'objetivos',
    title: 'Definir objetivos',
    summary: 'Crie metas (reserva, viagem, aposentadoria) e veja quanto aportar por mês.',
    category: 'ferramentas',
    icon: Target,
    minutes: 2,
    steps: [
      {
        route: '/goals',
        target: 'goals-header',
        title: 'Objetivos financeiros',
        description: 'Transforme "quero juntar dinheiro" em uma meta com valor e prazo. O progresso usa o total investido da carteira.',
      },
      {
        route: '/goals',
        target: 'goals-new',
        title: 'Criar um objetivo',
        description:
          'Informe o nome, o valor-alvo, a data e o CDI estimado. O sistema calcula o <b>aporte mensal necessário</b> considerando os rendimentos no caminho.',
      },
      {
        route: '/goals',
        target: 'goals-list',
        title: 'Acompanhar',
        description: 'Cada cartão mostra a barra de progresso, quanto falta e quantos meses restam. Toque em um objetivo para ver os detalhes.',
      },
    ],
  },
  {
    id: 'relatorios',
    title: 'Exportar relatórios',
    summary: 'Gere relatórios da carteira, de performance ou de IR em CSV ou PDF.',
    category: 'analise',
    icon: FileText,
    minutes: 1,
    steps: [
      {
        route: '/reports',
        target: 'report-type',
        title: 'Tipo de relatório',
        description:
          '<b>Carteira</b>: posição de cada investimento.<br><b>Performance</b>: rendimentos bruto e líquido.<br><b>Imposto de Renda</b>: ajuda na declaração anual.',
      },
      {
        route: '/reports',
        target: 'report-format',
        title: 'Formato',
        description: '<b>CSV</b> abre no Excel/Google Planilhas. <b>PDF</b> é ideal para guardar ou enviar ao contador.',
      },
      {
        route: '/reports',
        target: 'report-export',
        title: 'Gerar',
        description: 'Clique para baixar o arquivo. Marque a opção de incluir vencidos se precisar do histórico completo.',
      },
    ],
  },
  {
    id: 'proventos',
    title: 'Entender os proventos',
    summary: 'Dividendos, JCP, data-com e como o sistema prevê o que você vai receber.',
    category: 'analise',
    icon: Coins,
    minutes: 2,
    steps: [
      {
        route: '/charts',
        title: 'O que são proventos',
        description:
          '<b>Dividendos</b>: parte do lucro distribuída aos acionistas. Para a maioria dos investidores pessoa física é isenta; desde 2026 há retenção de 10% só quando uma mesma empresa paga mais de R$ 50 mil no mês.<br><b>JCP</b> (juros sobre capital próprio): também distribui lucro, mas já vem com IR retido na fonte.<br><br>Para ter direito, você precisa ter a ação no fim do pregão da <b>data-com</b>.',
      },
      {
        route: '/charts',
        target: 'chart-future-dividends',
        title: 'Previsão de proventos',
        description:
          'O sistema busca os proventos já anunciados de cada ação da carteira e multiplica pela quantidade que você tinha na data-com. Use o filtro por ticker para ver uma empresa específica.',
      },
      {
        route: '/charts',
        target: 'chart-dividends',
        title: 'Proventos recebidos',
        description:
          'O histórico vem da importação da B3 (Extrato de Movimentação). O botão <b>Zerar</b> apaga os proventos importados, útil para reimportar do zero.',
      },
    ],
  },
];

export function getTrainingModule(id: string) {
  return TRAINING_MODULES.find(m => m.id === id);
}
