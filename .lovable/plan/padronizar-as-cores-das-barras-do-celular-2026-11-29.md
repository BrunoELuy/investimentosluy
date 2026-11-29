# Padronizar as cores das barras do celular

## O que foi verificado
- O aplicativo instalado ainda declara verde (`#16a34a`) como cor de tema no manifesto, enquanto a página declara dourado (`#EAB308`). Essa divergência pode explicar a barra verde no Android.
- A interface já oferece temas claro e escuro.

## Correção proposta
1. Substituir o verde do aplicativo instalado pelo dourado já utilizado como identidade do InvestTracker, sem alterar as cores de ganhos e perdas.
2. Sincronizar a cor informada ao navegador com o tema ativo: dourado no modo claro e o fundo escuro do aplicativo no modo escuro. Informar também o esquema claro/escuro para os controles do sistema e alinhar o fundo de abertura ao tema inicial.
3. Preservar a disposição das telas e a área reservada aos botões Início, Recentes e Voltar, sem criar uma barra de navegação própria.

## Detalhes técnicos
- Corrigir `theme_color` e `background_color` no manifesto gerado por `vite.config.ts`.
- Integrar a atualização de `meta[name="theme-color"]` e `color-scheme` ao tema resolvido pelo provedor existente, usando os tokens da aparência atual.
- Manter uma cor inicial coerente em `index.html` para o período anterior ao carregamento da interface.
- Registrar a tarefa no roteiro e a regra de sincronização em `AGENTS.md` durante a implementação.

## Verificação
- Conferir as cores declaradas no manifesto e a atualização da cor ao alternar entre claro e escuro.
- Conferir a tela em largura de celular, sem rolagem horizontal ou sobreposição.
- A barra com os três botões pertence ao Android: a aplicação informa as cores, mas a aparência final depende do navegador e da versão do sistema. A confirmação dessa barra precisa ocorrer no celular real após publicar e reabrir o aplicativo; a atualização do manifesto de uma instalação existente pode não ser imediata.