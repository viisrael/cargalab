import { useEffect, useMemo, useState } from 'react';
import { analisarCenario, LIMITES_PADRAO, obterPerfil, type EtapaConfig } from '@cargalab/matematica';
import { api, ErroApi } from '../api';
import { CampoNumero, EditorEtapa } from '../componentes/EditorEtapa';
import { GraficoAcumulado, GraficoTaxa } from '../componentes/Graficos';
import { MemoriaCompleta, TabelaPrevisao } from '../componentes/MemoriaCalculo';
import { aplicarLoginSugerido, PainelAutenticacao, pendenciaLogin } from '../componentes/PainelAutenticacao';
import { fmt } from '../formatos';
import type { ConfigServidor, EstadoDemo, Rascunho } from '../tipos';

interface Props {
  config: ConfigServidor | null;
  rascunho: Rascunho;
  alterar: (r: Rascunho) => void;
  aoIniciar: (id: number) => void;
}

export const EXEMPLOS: { nome: string; descricao: string; etapas: EtapaConfig[] }[] = [
  {
    nome: 'Primeiro resultado: 10 req/s × 10 s',
    descricao: '100 tentativas previstas',
    etapas: [{ perfil: 'constante', parametros: { c: 10 }, duracao: 10 }],
  },
  {
    nome: 'Crescimento gradual: r(t) = 5 + 2t',
    descricao: '150 requisições em 10 s',
    etapas: [{ perfil: 'afim', parametros: { a: 5, b: 2 }, duracao: 10 }],
  },
  {
    nome: 'Transição contínua',
    descricao: 'Rampa até 25 req/s, depois 25 req/s',
    etapas: [
      { perfil: 'afim', parametros: { a: 5, b: 2 }, duracao: 10 },
      { perfil: 'constante', parametros: { c: 25 }, duracao: 5 },
    ],
  },
  {
    nome: 'Mudança brusca',
    descricao: 'Salto de 10 para 40 req/s',
    etapas: [
      { perfil: 'constante', parametros: { c: 10 }, duracao: 5 },
      { perfil: 'constante', parametros: { c: 40 }, duracao: 5 },
    ],
  },
  {
    nome: 'Pico de acessos: 5 + 50t·e^(−t)',
    descricao: 'Sobe até ~23 req/s e retorna',
    etapas: [{ perfil: 'composto', parametros: { a: 5, b: 50, k: 1 }, duracao: 10 }],
  },
];

function PainelDemo({ config }: { config: ConfigServidor | null }) {
  const [estado, setEstado] = useState<EstadoDemo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState({ atrasoPadraoMs: 300, trabalhadores: 4, tempoProcessamentoMs: 200, capacidade: 20 });
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    api
      .estadoDemo()
      .then((e) => {
        setEstado(e);
        setForm({ atrasoPadraoMs: e.config.atrasoPadraoMs, ...e.config.fila });
      })
      .catch((e: ErroApi) => setErro(e.message));
  }, []);

  const capacidade = form.tempoProcessamentoMs > 0 ? (form.trabalhadores * 1000) / form.tempoProcessamentoMs : Infinity;
  return (
    <details className="recolhivel cartao">
      <summary>API de demonstração</summary>
      {erro ? (
        <div className="mensagem erro">
          <span className="icone">!</span>
          <span>
            {erro} Inicie-a com <code>npm run dev</code> (porta 4000).
          </span>
        </div>
      ) : (
        <div className="coluna" style={{ gap: 12 }}>
          <p className="subtitulo">
            Em {config?.demoUrl ?? '…'}. Os atrasos e limites são simulados; as requisições e medições são reais.
          </p>
          <div className="linha-campos">
            <CampoNumero rotulo="Atraso padrão (ms)" valor={form.atrasoPadraoMs} aoMudar={(v) => setForm({ ...form, atrasoPadraoMs: v })} />
            <CampoNumero rotulo="Trabalhadores" valor={form.trabalhadores} aoMudar={(v) => setForm({ ...form, trabalhadores: v })} />
            <CampoNumero rotulo="Processamento (ms)" valor={form.tempoProcessamentoMs} aoMudar={(v) => setForm({ ...form, tempoProcessamentoMs: v })} />
            <CampoNumero rotulo="Capacidade da fila" valor={form.capacidade} aoMudar={(v) => setForm({ ...form, capacidade: v })} />
          </div>
          <p className="subtitulo">
            A rota <code>/produtos/fila</code> atende cerca de <b>{fmt(capacidade, 1)} req/s</b> (trabalhadores × 1000 ÷
            processamento). Acima disso, as requisições esperam; com a fila cheia, recebem 503.
          </p>
          <div className="acoes">
            <button
              className="botao"
              disabled={!estado}
              onClick={async () => {
                try {
                  setEstado(await api.configurarDemo(form));
                  setSalvo(true);
                  setTimeout(() => setSalvo(false), 2000);
                } catch (e) {
                  setErro((e as Error).message);
                }
              }}
            >
              Aplicar na API de demonstração
            </button>
            {salvo && <span className="subtitulo">Configuração aplicada.</span>}
          </div>
        </div>
      )}
    </details>
  );
}

export function TelaConfiguracao({ config, rascunho, alterar, aoIniciar }: Props) {
  const limites = config?.limites ?? LIMITES_PADRAO;
  const resultado = useMemo(() => analisarCenario(rascunho.cenario, limites), [rascunho.cenario, limites]);
  const [enviando, setEnviando] = useState(false);
  const [errosServidor, setErrosServidor] = useState<string[]>([]);
  const { etapas } = rascunho.cenario;
  const a = resultado.analise;

  const alvoSelecionado = config?.alvos.find((x) => x.url === rascunho.url)?.id ?? 'personalizada';
  const alvo = config?.alvos.find((x) => x.id === alvoSelecionado);
  const grupos = [...new Set(config?.alvos.map((x) => x.grupo) ?? [])];
  const faltaNoLogin = pendenciaLogin(rascunho.autenticacao);

  const mudarEtapa = (i: number, e: EtapaConfig) =>
    alterar({ ...rascunho, cenario: { etapas: etapas.map((x, j) => (j === i ? e : x)) } });

  const adicionarEtapa = () => {
    const ultima = etapas[0];
    const fim = obterPerfil(ultima.perfil).taxa(ultima.parametros, ultima.duracao);
    alterar({
      ...rascunho,
      cenario: {
        etapas: [
          ...etapas,
          { perfil: 'constante', parametros: { c: Number.isFinite(fim) ? Math.round(fim * 100) / 100 : 10 }, duracao: 5 },
        ],
      },
    });
  };

  const iniciar = async () => {
    setEnviando(true);
    setErrosServidor([]);
    try {
      const { id } = await api.iniciar(rascunho);
      aoIniciar(id);
    } catch (e) {
      setErrosServidor(e instanceof ErroApi ? e.erros : [(e as Error).message]);
    } finally {
      setEnviando(false);
    }
  };

  const opcoes = rascunho.opcoes;
  const mudarOpcao = (chave: keyof typeof opcoes, v: number) => alterar({ ...rascunho, opcoes: { ...opcoes, [chave]: v } });

  return (
    <>
      <div className="cabecalho-tela">
        <div>
          <h1>Configuração do teste</h1>
          <p>Escolha a API, o padrão de acessos e a duração. Confira a previsão matemática antes de iniciar.</p>
        </div>
      </div>

      <div className="grade-config">
        <div className="coluna coluna-fixa">
          <div className="cartao">
            <h2>Exemplos prontos</h2>
            <div className="coluna" style={{ gap: 6 }}>
              {EXEMPLOS.map((ex) => (
                <button
                  key={ex.nome}
                  className="botao exemplo"
                  onClick={() => alterar({ ...rascunho, nome: ex.nome, cenario: { etapas: ex.etapas.map((e) => ({ ...e, parametros: { ...e.parametros } })) } })}
                >
                  <span>{ex.nome}</span>
                  <span className="subtitulo">{ex.descricao}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="cartao coluna" style={{ gap: 12 }}>
            <h2>API alvo</h2>
            <label className="campo">
              Nome do cenário
              <input value={rascunho.nome} onChange={(e) => alterar({ ...rascunho, nome: e.target.value })} maxLength={120} />
            </label>
            <label className="campo">
              Rota
              <select
                value={alvoSelecionado}
                onChange={(e) => {
                  const novo = config?.alvos.find((x) => x.id === e.target.value);
                  if (!novo) alterar({ ...rascunho, url: '' });
                  else if (novo.login) alterar({ ...rascunho, url: novo.url, autenticacao: aplicarLoginSugerido(rascunho.autenticacao, novo.login) });
                  else alterar({ ...rascunho, url: novo.url });
                }}
              >
                {grupos.map((g) => (
                  <optgroup key={g} label={g}>
                    {config?.alvos
                      .filter((x) => x.grupo === g)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nome}
                        </option>
                      ))}
                  </optgroup>
                ))}
                <option value="personalizada">Outra URL (GET)…</option>
              </select>
              {alvo && <span className="dica">{alvo.comportamento}</span>}
            </label>
            <label className="campo">
              URL (requisições GET)
              <input className="mono" value={rascunho.url} onChange={(e) => alterar({ ...rascunho, url: e.target.value })} placeholder="http://localhost:4000/produtos" />
              {!config?.permitirExterno && <span className="dica">Somente endereços locais (localhost).</span>}
            </label>
          </div>

          <PainelAutenticacao
            valor={rascunho.autenticacao}
            alterar={(autenticacao) => alterar({ ...rascunho, autenticacao })}
            permitirExterno={config?.permitirExterno ?? false}
          />

          {etapas.map((e, i) => (
            <EditorEtapa
              key={i}
              etapa={e}
              indice={i}
              total={etapas.length}
              aoMudar={(n) => mudarEtapa(i, n)}
              aoRemover={i > 0 ? () => alterar({ ...rascunho, cenario: { etapas: etapas.slice(0, 1) } }) : undefined}
            />
          ))}
          {etapas.length < limites.etapasMaximas && (
            <button className="botao" onClick={adicionarEtapa}>
              + Adicionar segunda etapa (analisar a transição)
            </button>
          )}

          <details className="recolhivel cartao">
            <summary>Opções de execução</summary>
            <div className="linha-campos">
              <CampoNumero rotulo="Timeout (ms)" valor={opcoes.timeoutMs} dica="Espera máxima por resposta completa." aoMudar={(v) => mudarOpcao('timeoutMs', v)} />
              <CampoNumero
                rotulo="Máx. simultâneas"
                valor={opcoes.maxConcorrentes}
                dica={`Limite do gerador (até ${config?.limitesExecucao.concorrenciaMaxima ?? 500}).`}
                aoMudar={(v) => mudarOpcao('maxConcorrentes', v)}
              />
              <CampoNumero
                rotulo="Tolerância de atraso (ms)"
                valor={opcoes.toleranciaAtrasoMs}
                dica="Disparo mais atrasado que isso é contado como não enviado."
                aoMudar={(v) => mudarOpcao('toleranciaAtrasoMs', v)}
              />
            </div>
            <p className="subtitulo" style={{ marginTop: 8 }}>
              Limites do teste: até {limites.duracaoMaxima} s, {limites.taxaMaxima} req/s e {fmt(limites.requisicoesMaximas)} requisições.
            </p>
          </details>

          <PainelDemo config={config} />

          <div className="cartao coluna" style={{ gap: 10 }}>
            {errosServidor.length > 0 && (
              <div className="mensagem erro">
                <span className="icone">!</span>
                <ul>
                  {errosServidor.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {faltaNoLogin && (
              <div className="mensagem aviso">
                <span className="icone">i</span>
                <span>{faltaNoLogin}</span>
              </div>
            )}
            <button
              className="botao primario grande"
              disabled={!resultado.valido || enviando || !rascunho.url || faltaNoLogin !== null}
              onClick={iniciar}
            >
              {enviando ? (rascunho.autenticacao?.ativa ? 'Fazendo login e iniciando…' : 'Iniciando…') : a && resultado.valido ? `Iniciar teste — ${fmt(a.totalProgramado)} requisições` : 'Iniciar teste'}
            </button>
          </div>
        </div>

        <div className="coluna">
          {resultado.erros.length > 0 && (
            <div className="mensagem erro" role="alert">
              <span className="icone">!</span>
              <ul>
                {resultado.erros.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          {resultado.avisos.map((av) => (
            <div className="mensagem aviso" key={av}>
              <span className="icone">i</span>
              <span>{av}</span>
            </div>
          ))}

          {a && (
            <>
              <div className="blocos">
                <div className="bloco destaque">
                  <div className="rotulo">Requisições programadas</div>
                  <div className="valor">{fmt(a.totalProgramado)}</div>
                  <div className="detalhe">⌊N⌋, com N = {fmt(a.totalPrevisto, 4)}</div>
                </div>
                <div className="bloco">
                  <div className="rotulo">Duração</div>
                  <div className="valor">{fmt(a.duracaoTotal)} s</div>
                  <div className="detalhe">{a.etapas.length} etapa{a.etapas.length > 1 ? 's' : ''}</div>
                </div>
                <div className="bloco">
                  <div className="rotulo">Taxa máxima</div>
                  <div className="valor">{fmt(a.taxaMaxima, 1)}</div>
                  <div className="detalhe">req/s</div>
                </div>
                <div className="bloco">
                  <div className="rotulo">Taxa mínima</div>
                  <div className="valor">{fmt(a.taxaMinima, 1)}</div>
                  <div className="detalhe">req/s</div>
                </div>
                <div className="bloco">
                  <div className="rotulo">Taxa média</div>
                  <div className="valor">{fmt(a.totalPrevisto / a.duracaoTotal, 1)}</div>
                  <div className="detalhe">N ÷ duração, req/s</div>
                </div>
              </div>

              <div className="cartao">
                <div className="duas-colunas">
                  <GraficoTaxa curva={a.curva} transicao={a.transicao?.instante} />
                  <GraficoAcumulado curva={a.curva} transicao={a.transicao?.instante} />
                </div>
              </div>

              <div className="cartao">
                <div className="cartao-titulo">
                  <h2>Previsão por instante</h2>
                  <span className="subtitulo">Taxa, sua variação e a quantidade acumulada prevista</span>
                </div>
                <TabelaPrevisao linhas={a.tabela} etapas={a.etapas.length} />
              </div>

              <div className="cartao-titulo" style={{ marginTop: 8, marginBottom: 0 }}>
                <h2>Memória de cálculo</h2>
                <span className="subtitulo">Funções, derivadas, primitivas, integrais e limites deste cenário</span>
              </div>
              <MemoriaCompleta analise={a} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
