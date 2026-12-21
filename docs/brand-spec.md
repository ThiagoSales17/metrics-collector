# Identidade e design system

- **Nome:** EconomyTracker.
- **Direção:** bolsa/terminal editorial em preto e branco, com blocos sólidos vermelhos e verdes. Sem gradientes decorativos, sem sombras suaves, sem cantos arredondados, sem emojis como ícones e sem estética de dashboard SaaS.
- **Paleta:**
  - preto `#000000` e branco `#ffffff` como única base (sem creme, bege, papel ou verde-escuro);
  - verde `#00a651` para alta, verificado, disponível e blocos positivos;
  - vermelho `#ff1e1e` para baixa, alerta, ação primária e blocos negativos;
  - cinza neutro `#555555` apenas para texto secundário.
- **Tipografia:**
  - display: **Outfit Variable** (títulos em caixa alta, peso 900, tracking apertado);
  - corpo: **Instrument Sans Variable**;
  - dados/tickers: **JetBrains Mono Variable** com `tabular-nums`.
- **Navegação:** barra flutuante branca com borda preta e sombra dura, logo em bloco verde, item ativo vermelho; rodapé preto com CTA gigante.
- **Movimento:** GSAP + ScrollTrigger (entrada do hero, reveals com `immediateRender:false`, escala/opacidade no tile de imagem, scrub de texto no manifesto); hover physics em cards; marquee de cotações reais; accordion horizontal de escopos.
- **Componentes:** bordas de 2px, blocos de KPI sólidos (preto/branco/verde/vermelho), botões retangulares com deslocamento duro no hover, tabelas com cabeçalho preto e células de variação em blocos verdes/vermelhos, selo Verificada verde e Não verificada branco com contorno.
- **Gráficos:** SVG próprio. Candlestick (velas japonesas) com corpo verde/vermelho, pavio, linha de fechamento, volume no painel inferior, tooltip OHLC e tabela alternativa. Lorenz em preto com área verde e anotação vermelha; distribuição em barras verdes; linhas históricas em verde/vermelho. Nada de candles inventados ou book fictício.
- **Ativos oficiais (com disclaimer de fã):** `public/earthmc-logo.avif` no rodapé; `public/earthmc-globe.webp` e `public/earthmc-market.avif` mantidos como referência. O ShopWatch foi referência apenas funcional, sem cópia de marca, textos ou CSS.
