import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen, ShieldCheck } from "lucide-react";

export function MetodologiaPage() {
  return (
    <div className="container page methodology-page">
      <header className="page-header narrow-header">
        <div>
          <span className="eyebrow"><BookOpen size={14} /> Metodologia e limites</span>
          <h1>Números honestos<br /><em>precisam de método.</em></h1>
          <p className="page-lede">Tudo o que o EconomyTracker mostra vem de dados observados do EarthMC ou de lojas registradas no site. Esta página explica de onde vem cada número, como é calculado e o que ele não consegue dizer.</p>
        </div>
      </header>

      <div className="methodology-layout">
        <aside className="methodology-toc panel">
          <span className="eyebrow">Nesta página</span>
          <a href="#fontes">1. Fontes dos dados</a>
          <a href="#riqueza">2. Riqueza, Gini e Lorenz</a>
          <a href="#bolsa">3. Bolsa de índices</a>
          <a href="#lojas">4. Lojas, selos e TP</a>
          <a href="#avaliacoes">5. Avaliações</a>
          <a href="#privacidade">6. Privacidade e segurança</a>
          <a href="#limites">7. Limitações</a>
        </aside>

        <article className="methodology-body">
          <section id="fontes">
            <h2>1. Fontes dos dados</h2>
            <p>O projeto nasceu do repositório <code>earthmc-economia</code>, que coleta snapshots da API oficial v4 do EarthMC. Quatro snapshots reais foram importados como base histórica:</p>
            <ul>
              <li><strong>25/10/2026</strong> — 45.972 nomes consultados; 5.809 towns; 244 nações.</li>
              <li><strong>01/11/2026</strong> — 51.278 nomes; 5.842 towns; 246 nações.</li>
              <li><strong>08/11/2026</strong> — 56.102 nomes; 5.878 towns; 248 nações.</li>
              <li><strong>15/11/2026</strong> — 61.258 nomes; 5.899 towns; 250 nações.</li>
            </ul>
            <p>O servidor agenda uma coleta pública a cada <strong>15 minutos</strong> quando a variável <code>EARTHMC_API_KEY</code> está configurada, respeitando o limite oficial de 180 requisições/minuto (usamos orçamento padrão de 75/min). Sem chave, a API v4 responde <code>401</code>; nesse caso o site continua exibindo os snapshots reais já importados e informa que a coleta está aguardando a chave.</p>
            <p>Os snapshots incluem jogadores com saldo, jogadores zerados e nomes de coletas antigas reconsultados para lidar com <em>opt-out</em>. Por isso o total de “nomes consultados” pode ser maior que o número de residents atual. O campo <code>balance</code> é o saldo virtual exibido em <code>/res</code>, <code>/t</code> e <code>/n</code>; ouro físico em inventário ou enderchest não entra.</p>
          </section>

          <section id="riqueza">
            <h2>2. Riqueza, Gini e Lorenz</h2>
            <div className="formula-box">
              <code>Gini = (2 · Σ i · xᵢ) / (n · Σ xᵢ) − (n + 1) / n</code>
              <span>com xᵢ ordenado do menor para o maior saldo.</span>
            </div>
            <p>O Gini varia de 0 (igualdade perfeita) a 1 (toda a riqueza em uma pessoa). Com muitos jogadores zerados, a mediana 0 é real e não é bug. Por isso mostramos mediana, p90, p99, Top 1% e Top 10% junto da média. A curva de Lorenz mostra a fração acumulada da riqueza detida por cada fração acumulada da população.</p>
            <p>Riqueza de jogadores e cofres de towns/nações são contabilizados separadamente no detalhamento; o total agregado é rotulado como “ouro observado” e inclui as três classes. O crescimento do total de gold <strong>não é inflação</strong>: inflação exige uma cesta de preços observada ao longo do tempo.</p>
          </section>

          <section id="bolsa">
            <h2>3. Bolsa de índices</h2>
            <p>A Bolsa do EconomyTracker é uma <strong>bolsa de índices sintéticos em pontos</strong>, com quatro tipos de ativo: Global (<code>ETG</code>), Nações (<code>N-*</code>), Towns (<code>T-*</code>) e Lojas (<code>S-*</code>). Ela não é um mercado de ações, não representa cotas de propriedade e não movimenta gold real.</p>
            <h3>Fórmula</h3>
            <div className="formula-box">
              <code>L(t) = 100 × ∏ⱼ (xⱼ(t) / xⱼ(base))^(wⱼ)</code>
              <span>média geométrica ponderada das variações; pesos iguais entre dimensões disponíveis; base 100 na primeira observação.</span>
            </div>
            <p>Se uma dimensão não tem base positiva ou cobertura suficiente, ela fica de fora e o peso é redistribuído. Cada observação guarda as dimensões usadas, a cobertura e a versão da metodologia.</p>
            <h3>Dimensões</h3>
            <ul>
              <li><strong>Global:</strong> capital dos jogadores (Σ saldos virtuais observados), população observada e número de towns. O seed inclui a série intradiária real de 09–10/10 (coletas a cada 15–35 min) para candles OHLC; os snapshots semanais entram nas datas reais. Atividade registrada e oferta em estoque entram quando há lojas verificadas opt-in com cobertura mínima.</li>
              <li><strong>Nação e Town:</strong> cofre institucional, população e território; atividade/oferta das lojas verificadas opt-in da região quando há cobertura.</li>
              <li><strong>Loja:</strong> estoque ofertado, unidades em estoque e anúncios ativos; lojas verificadas também usam receita rastreada, unidades e transações dos últimos 30 dias.</li>
            </ul>
            <h3>Candles, volume e cobertura</h3>
            <p>Cada barra horária usa <code>open</code> = primeira observação, <code>high/low</code> = máximo/mínimo observados e <code>close</code> = última. Com uma única observação, a barra é plana. O volume é a soma real de vendas de lojas opt-in no período; sem lojas conectadas, fica zerado e aparece como “—”. Não há interpolação de datas sem coleta, book fictício, candles aleatórios ou média móvel usada como sinal de compra.</p>
            <p>No seed histórico, os índices macro têm um ponto por snapshot (semanal). O histórico de cada ativo começa na primeira observação real. Lojas manuais não verificadas só entram na Bolsa com dados declarados e claramente rotulados; a atividade dos índices macro usa apenas lojas verificadas com opt-in específico.</p>
            <Link to="/bolsa" className="text-link">Abrir a Bolsa <ArrowUpRight size={14} /></Link>
          </section>

          <section id="lojas">
            <h2>4. Lojas, selos e comando de TP</h2>
            <p><strong>Verificada</strong> significa que a loja foi importada de uma conexão com API key válida, aparece no <code>/shop</code> recente e tem correspondência de localização/itens. O selo atesta propriedade e origem dos dados, não qualidade, preço justo ou idoneidade. Se a chave for revogada ou a sincronização expirar, o selo é removido.</p>
            <p><strong>Não verificada</strong> é um cadastro manual da comunidade. Coordenadas, preços e estoque podem estar desatualizados e devem ser confirmados no jogo. Publicação no diretório e participação na Bolsa são opt-ins separados, desligados por padrão para lojas sincronizadas.</p>
            <p>O EarthMC não tem <code>/tp x y z</code> nem teleporte jogador→jogador. Os comandos exibidos são <code>/t spawn &lt;Town&gt;</code> e/ou <code>/n spawn &lt;Nation&gt;</code>, com a condição de acesso (spawn público/outsider, própria nação ou aliada). Eles levam ao spawn, não à porta da loja; o jogador segue as coordenadas e o mapa oficial. Quando não há town/nação resolvida, mostramos apenas coordenadas e mapa.</p>
          </section>

          <section id="avaliacoes">
            <h2>5. Avaliações</h2>
            <p>Qualquer usuário logado pode avaliar uma loja com 1–5 estrelas, comentário curto e tags. É uma avaliação por usuário/loja, editável e apagável. O dono não pode avaliar a própria loja e pode responder uma vez por avaliação. Não chamamos isso de “compra verificada”: não há confirmação de transação.</p>
            <p>A média exibida é a média bruta com <code>n</code> avaliações e distribuição por estrela. Para ordenação usamos média bayesiana <code>(n/(n+m))·R + (m/(n+m))·C</code>, com <code>m = 8</code> e <code>C</code> = média global (ou 3,8 quando há menos de 20 avaliações), para evitar que uma única nota 5 domine o ranking.</p>
          </section>

          <section id="privacidade">
            <h2>6. Privacidade e segurança</h2>
            <ul>
              <li>A API key do usuário é criptografada em repouso com AES-256-GCM; depois de salva, nunca volta ao navegador.</li>
              <li>Nomes de compradores em eventos de venda ficam privados para o dono da loja e nunca aparecem no diretório ou na Bolsa.</li>
              <li>O servidor não move gold nem itens. A API oficial permite consultar dados e lojas; não executar comandos no jogo.</li>
              <li>Dados públicos do EarthMC respeitam opt-out: quem optou por não aparecer fica fora da amostra pública.</li>
            </ul>
          </section>

          <section id="limites">
            <h2>7. Limitações que você deve lembrar</h2>
            <ul>
              <li>A amostra pública não é o servidor inteiro: opt-out e ouro físico fora dos saldos não aparecem.</li>
              <li>Os snapshots do seed vão de 25/10 a 15/11/2026; sem <code>EARTHMC_API_KEY</code> não há dados novos após essa data.</li>
              <li>O endpoint <code>/shop</code> tem cooldown de 1h por chave e os eventos SSE pertencem ao dono da loja. Não existe endpoint público global de todas as lojas.</li>
              <li>Índices da Bolsa são sintéticos, em pontos, e não uma recomendação de investimento.</li>
              <li>Lojas não verificadas e avaliações são contribuições da comunidade e podem conter erros.</li>
            </ul>
          </section>

          <div className="methodology-foot panel">
            <ShieldCheck size={20} />
            <p>EconomyTracker é uma ferramenta de fã, sem vínculo com EarthMC, Mojang ou Microsoft. Dúvidas sobre um dado? A fonte e a data aparecem em cada gráfico e ficha.</p>
          </div>
        </article>
      </div>
    </div>
  );
}
