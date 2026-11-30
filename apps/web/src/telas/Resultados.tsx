import { useEffect, useMemo, useState } from 'react';
import { analisarCenario, criarFuncaoCarga, obterPerfil } from '@cargalab/matematica';
import { api, ErroApi, escreverCabecalhos } from '../api';
import { CORES_DESFECHO, GraficoDesfechos, GraficoLatencia, GraficoProgramadaEnviada, GraficoSimultaneas } from '../componentes/Graficos';
import { MemoriaCompleta } from '../componentes/MemoriaCalculo';
import { fmt, fmtData, fmtMs, fmtPct, ROTULO_ESTADO } from '../formatos';
import type { Execucao, Rascunho, Resumo, SegundoSerie } from '../tipos';
import { Bloco } from './Execucao';

function observacoes(exec: Execucao, r: Resumo, serie: SegundoSerie[]): string[] {
  const obs: string[] = [];
  if (r.enviadas === r.programadas) {
    obs.push(`O gerador iniciou todas as ${fmt(r.programadas)} requisições programadas.`);
  }
  if (r.naoEnviadasPorMotivo.limite_concorrencia > 0) {
    obs.push(
      `${fmt(r.naoEnviadasPorMotivo.limite_concorrencia)} não foram enviadas porque já havia ${exec.opcoes.maxConcorrentes} requisições em andamento (limite do gerador). Isso é uma limitação do gerador, não uma falha da API — mas indica que as respostas estavam demorando a voltar.`,
    );
  }
  if (r.naoEnviadasPorMotivo.atraso_gerador > 0) {
    obs.push(
      `${fmt(r.naoEnviadasPorMotivo.atraso_gerador)} perderam o horário por mais de ${exec.opcoes.toleranciaAtrasoMs} ms (o próprio gerador estava sobrecarregado).`,
    );
  }
  if (r.naoIniciadas > 0) obs.push(`O teste foi interrompido: ${fmt(r.naoIniciadas)} disparos não chegaram ao horário.`);
  if (r.porStatus['503']) {
    obs.push(`A API respondeu 503 em ${fmt(r.porStatus['503'])} requisições: rejeitou a carga por falta de capacidade (fila cheia).`);
  }
  const login = exec.opcoes.autenticacao;
  if (r.porStatus['401']) {
    obs.push(
      login
        ? `A API respondeu 401 em ${fmt(r.porStatus['401'])} requisições mesmo com o token do login: o token pode ter expirado ou não ser aceito por esta rota.`
        : `A API respondeu 401 em ${fmt(r.porStatus['401'])} requisições: a rota exige login. Ative "Autenticação na API alvo" na Configuração.`,
    );
  }
  if (r.porStatus['403']) {
    obs.push(`A API respondeu 403 em ${fmt(r.porStatus['403'])} requisições: o usuário do login não tem permissão para esta rota.`);
  }
  if (r.porStatus['429']) {
    obs.push(
      `A API respondeu 429 em ${fmt(r.porStatus['429'])} requisições: um limitador de taxa recusou o excesso${login ? ' (todas as requisições usam o mesmo usuário, e limites por usuário contam todas juntas)' : ''}.`,
    );
  }
  if (r.timeouts > 0) obs.push(`${fmt(r.timeouts)} requisições não receberam resposta completa em ${exec.opcoes.timeoutMs} ms.`);
  if (r.errosConexao > 0) obs.push(`${fmt(r.errosConexao)} tentativas falharam ao conectar (${Object.keys(r.errosPorMotivo).join(', ')}).`);

  // Tendência do tempo de resposta: compara cada segundo com a linha de base (primeiro terço do teste)
  // e relaciona o primeiro segundo de degradação com a taxa programada r(t) naquele instante.
  const comLatencia = serie.filter((s) => s.latenciaMediaMs !== null);
  if (comLatencia.length >= 3) {
    const terco = Math.max(1, Math.floor(comLatencia.length / 3));
    const base = comLatencia.slice(0, terco).reduce((s, x) => s + (x.latenciaMediaMs ?? 0), 0) / terco;
    const degradado = comLatencia.find((s) => (s.latenciaMediaMs ?? 0) > base * 1.3 && (s.latenciaMediaMs ?? 0) - base > 20);
    if (degradado) {
      const f = criarFuncaoCarga(exec.cenario);
      const pior = Math.max(...comLatencia.map((s) => s.latenciaMediaMs ?? 0));
      obs.push(
        `O tempo médio de resposta saiu da linha de base (≈ ${fmtMs(base)}) a partir do segundo ${degradado.segundo}, quando a taxa programada era r(${degradado.segundo}) ≈ ${fmt(f.taxa(Math.min(degradado.segundo, f.duracaoTotal)), 1)} req/s, e chegou a ${fmtMs(pior)}: a API desacelerou com o aumento da carga.`,
      );
    } else {
      obs.push(`O tempo médio de resposta ficou estável (≈ ${fmtMs(base)}) ao longo do teste.`);
    }
  }
  const maiorFila = Math.max(0, ...serie.map((s) => s.filaDemo ?? 0));
  if (maiorFila > 0) {
    const inicioFila = serie.find((s) => (s.filaDemo ?? 0) > 0)!;
    obs.push(
      `A fila da API de demonstração começou a se formar no segundo ${inicioFila.segundo} e chegou a ${fmt(maiorFila)} requisições aguardando: a demanda passou da capacidade de atendimento.`,
    );
  }
  return obs;
}

function Conservacao({ r }: { r: Resumo }) {
  const a = r.enviadas + r.naoEnviadas + r.naoIniciadas === r.programadas;
  const b = r.sucessos + r.falhasHttp + r.errosConexao + r.timeouts + r.canceladas === r.enviadas;
  return (
    <div className="coluna" style={{ gap: 6 }}>
      <div className="equacao">
        programadas ({r.programadas}) = enviadas ({r.enviadas}) + não enviadas ({r.naoEnviadas}) + não iniciadas ({r.naoIniciadas}){' '}
        <span className={a ? 'ok' : 'falha'}>{a ? '✓' : '✗'}</span>
      </div>
      <div className="equacao">
        enviadas ({r.enviadas}) = sucessos ({r.sucessos}) + falhas HTTP ({r.falhasHttp}) + erros de conexão ({r.errosConexao}) + timeouts (
        {r.timeouts}) + canceladas ({r.canceladas}) <span className={b ? 'ok' : 'falha'}>{b ? '✓' : '✗'}</span>
      </div>
    </div>
  );
}

export function TelaResultados({ id, aoRepetir, aoExcluir }: { id: number; aoRepetir: (r: Rascunho) => void; aoExcluir: () => void }) {
  const [exec, setExec] = useState<Execucao | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    setExec(null);
    setErro(null);
    api.execucao(id).then(setExec).catch((e: ErroApi) => setErro(e.message));
  }, [id]);

  const analise = useMemo(() => (exec ? analisarCenario(exec.cenario).analise : null), [exec]);

  if (erro) return <div className="mensagem erro">{erro}</div>;
  if (!exec) return <div className="vazio">Carregando…</div>;
  if (exec.estado === 'executando') return <div className="vazio">Este teste ainda está em execução.</div>;
  const r = exec.resumo;
  const serie = exec.serie ?? [];

  const descricaoCenario = exec.cenario.etapas
    .map((e) => `${obterPerfil(e.perfil).nome} (${obterPerfil(e.perfil).funcao.toLowerCase()})`)
    .join(' → ');

  return (
    <>
      <div className="cabecalho-tela">
        <div>
          <h1>
            Resultado #{exec.id} — {exec.nome}
          </h1>
          <p>
            <span className={`status-pilula ${exec.estado}`}>{ROTULO_ESTADO[exec.estado]}</span> {fmtData(exec.iniciadoEm)} · {descricaoCenario} ·{' '}
            <code>{exec.alvoUrl}</code>
          </p>
        </div>
        <div className="acoes">
          <button
            className="botao primario"
            onClick={() =>
              aoRepetir({
                nome: exec.nome,
                url: exec.alvoUrl,
                cenario: exec.cenario,
                opcoes: exec.opcoes,
                autenticacao: exec.opcoes.autenticacao
                  ? { ...exec.opcoes.autenticacao, ativa: true, senha: '', cabecalhos: escreverCabecalhos(exec.opcoes.autenticacao.cabecalhos) }
                  : undefined,
              })
            }
          >
            ↻ Repetir cenário
          </button>
          <a className="botao" href={api.urlCsv(exec.id, 'requisicoes')} download>
            CSV das requisições
          </a>
          <a className="botao" href={api.urlCsv(exec.id, 'segundos')} download>
            CSV por segundo
          </a>
          <button
            className="botao perigo"
            onClick={async () => {
              if (!confirm(`Excluir a execução #${exec.id} do histórico? Esta ação não pode ser desfeita.`)) return;
              await api.excluir(exec.id);
              aoExcluir();
            }}
          >
            Excluir
          </button>
        </div>
      </div>

      {!r ? (
        <div className="mensagem erro">Esta execução não tem resultados salvos (o servidor foi encerrado durante o teste).</div>
      ) : (
        <div className="coluna">
          <div className="cartao">
            <h2>Carga programada × o que aconteceu</h2>
            <div className="blocos">
              <Bloco rotulo="Previsto pela integral" valor={fmt(exec.totalPrevisto, 2)} detalhe="N = ∫ r(t) dt" />
              <Bloco rotulo="Programadas" valor={fmt(r.programadas)} detalhe="deveriam ser iniciadas" cor="var(--serie-1)" destaque />
              <Bloco rotulo="Enviadas" valor={fmt(r.enviadas)} detalhe={fmtPct(r.programadas ? r.enviadas / r.programadas : null) + ' das programadas'} cor="var(--serie-2)" />
              <Bloco
                rotulo="Não enviadas"
                valor={fmt(r.naoEnviadas)}
                detalhe={
                  r.naoEnviadas
                    ? `${fmt(r.naoEnviadasPorMotivo.limite_concorrencia)} por limite · ${fmt(r.naoEnviadasPorMotivo.atraso_gerador)} por atraso`
                    : 'limitação do gerador'
                }
                cor={CORES_DESFECHO.naoEnviadas}
              />
              {r.naoIniciadas > 0 && <Bloco rotulo="Não iniciadas" valor={fmt(r.naoIniciadas)} detalhe="pela interrupção" />}
              <Bloco
                rotulo="Atraso de disparo"
                valor={fmtMs(r.atrasoDisparoMedioMs)}
                detalhe={`médio · máximo ${fmtMs(r.atrasoDisparoMaxMs)}`}
              />
            </div>
          </div>

          <div className="cartao">
            <h2>Respostas</h2>
            <div className="blocos">
              <Bloco rotulo="Sucessos HTTP" valor={fmt(r.sucessos)} detalhe={`taxa de sucesso: ${fmtPct(r.taxaSucesso)}`} cor={CORES_DESFECHO.sucessos} />
              <Bloco rotulo="Falhas HTTP" valor={fmt(r.falhasHttp)} detalhe="status 4xx/5xx" cor={CORES_DESFECHO.falhasHttp} />
              <Bloco rotulo="Erros de conexão" valor={fmt(r.errosConexao)} cor={CORES_DESFECHO.errosConexao} />
              <Bloco rotulo="Timeouts" valor={fmt(r.timeouts)} detalhe={`limite: ${exec.opcoes.timeoutMs} ms`} cor={CORES_DESFECHO.timeouts} />
              <Bloco rotulo="Canceladas" valor={fmt(r.canceladas)} detalhe="pela interrupção" cor={CORES_DESFECHO.canceladas} />
              <Bloco rotulo="Tempo médio" valor={fmtMs(r.latenciaMediaMs)} detalhe={`mín. ${fmtMs(r.latenciaMinMs)} · máx. ${fmtMs(r.latenciaMaxMs)}`} />
              <Bloco rotulo="p95" valor={fmtMs(r.latenciaP95Ms)} detalhe="≥ 95% das respostas HTTP ficaram abaixo ou iguais" />
            </div>
          </div>

          <div className="duas-colunas">
            <div className="cartao">
              <h2>Interpretação</h2>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {observacoes(exec, r, serie).map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
              <p className="subtitulo" style={{ marginTop: 12 }}>
                Os resultados descrevem o comportamento observado neste computador e nesta configuração.
              </p>
            </div>
            <div className="cartao coluna" style={{ gap: 12 }}>
              <h2>Contagens</h2>
              <Conservacao r={r} />
              <div className="tabela-rolagem">
                <table>
                  <thead>
                    <tr>
                      <th className="esq">Status / motivo</th>
                      <th>Quantidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(r.porStatus).map(([s, n]) => (
                      <tr key={s}>
                        <td className="esq">HTTP {s}</td>
                        <td className="num">{fmt(n)}</td>
                      </tr>
                    ))}
                    {Object.entries(r.errosPorMotivo).map(([m, n]) => (
                      <tr key={m}>
                        <td className="esq">Conexão: {m}</td>
                        <td className="num">{fmt(n)}</td>
                      </tr>
                    ))}
                    {r.timeouts > 0 && (
                      <tr>
                        <td className="esq">Timeout</td>
                        <td className="num">{fmt(r.timeouts)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="cartao">
            <GraficoProgramadaEnviada serie={serie} />
          </div>
          <div className="duas-colunas">
            <div className="cartao">
              <GraficoDesfechos serie={serie} />
            </div>
            <div className="cartao">
              <GraficoLatencia serie={serie} />
            </div>
          </div>
          <div className="cartao">
            <GraficoSimultaneas serie={serie} />
          </div>

          <details className="recolhivel cartao">
            <summary>Tabela por segundo</summary>
            <div className="tabela-rolagem" style={{ maxHeight: 420 }}>
              <table>
                <thead>
                  <tr>
                    <th className="esq">Segundo</th>
                    <th>Programadas</th>
                    <th>Enviadas</th>
                    <th>Não enviadas</th>
                    <th>Sucessos</th>
                    <th>Falhas HTTP</th>
                    <th>Timeouts</th>
                    <th>Erros</th>
                    <th>Média</th>
                    <th>p95</th>
                    <th>Pico simultâneas</th>
                  </tr>
                </thead>
                <tbody>
                  {serie.map((s) => (
                    <tr key={s.segundo}>
                      <td className="esq num">
                        {s.segundo} → {s.segundo + 1}
                      </td>
                      <td className="num">{s.programadas}</td>
                      <td className="num">{s.enviadas}</td>
                      <td className="num">{s.naoEnviadas}</td>
                      <td className="num">{s.sucessos}</td>
                      <td className="num">{s.falhasHttp}</td>
                      <td className="num">{s.timeouts}</td>
                      <td className="num">{s.errosConexao}</td>
                      <td className="num">{fmtMs(s.latenciaMediaMs)}</td>
                      <td className="num">{fmtMs(s.latenciaP95Ms)}</td>
                      <td className="num">{s.picoEmAndamento}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          {analise && (
            <details className="recolhivel cartao">
              <summary>Memória de cálculo do cenário</summary>
              <MemoriaCompleta analise={analise} />
            </details>
          )}

          <p className="subtitulo">
            Opções: timeout {exec.opcoes.timeoutMs} ms · até {exec.opcoes.maxConcorrentes} simultâneas · tolerância de atraso{' '}
            {exec.opcoes.toleranciaAtrasoMs} ms · duração real {fmt((exec.duracaoRealMs ?? 0) / 1000, 2)} s.
            {exec.opcoes.autenticacao && (
              <>
                {' '}
                Login antes do teste como <b>{exec.opcoes.autenticacao.usuario}</b> em <code>{exec.opcoes.autenticacao.url}</code>; o token
                foi enviado em <code>Authorization: Bearer</code>.
              </>
            )}
          </p>
        </div>
      )}
    </>
  );
}
