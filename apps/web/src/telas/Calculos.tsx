import { useMemo, useState } from 'react';
import {
  analisarCenario,
  criarFuncaoCarga,
  gerarAgenda,
  LIMITES_PADRAO,
  LISTA_PERFIS,
  obterPerfil,
  ROTULOS_REGRAS_DERIVADA,
  ROTULOS_REGRAS_INTEGRAL,
  type CenarioConfig,
  type EtapaConfig,
} from '@cargalab/matematica';
import { EditorEtapa, etapaPadrao } from '../componentes/EditorEtapa';
import { Formula } from '../componentes/Formula';
import { GraficoAcumulado, GraficoTaxa, Miniatura } from '../componentes/Graficos';
import { MemoriaCompleta, TabelaPrevisao } from '../componentes/MemoriaCalculo';
import { fmt } from '../formatos';
import type { ConfigServidor, Rascunho } from '../tipos';
import { EXEMPLOS } from './Configuracao';

interface Props {
  config: ConfigServidor | null;
  rascunho: Rascunho;
  /** Leva o cenário demonstrado para a Configuração. */
  aoUsar: (cenario: CenarioConfig) => void;
}

/** "Regra da potência" → "potência"; "Integração por partes" → "integração por partes". */
const curta = (rotulo: string) => {
  const s = rotulo.replace(/^Regra d[aeo]s? /, '');
  return s.charAt(0).toLowerCase() + s.slice(1);
};

const copiar = (etapas: EtapaConfig[]): CenarioConfig => ({ etapas: etapas.map((e) => ({ ...e, parametros: { ...e.parametros } })) });

/** Onde cada conteúdo de Cálculo entra no teste de carga. */
const MODULOS = [
  {
    titulo: '1. Funções',
    latex: 'r(t)',
    texto:
      'Cada tipo de teste é uma função r(t), em requisições por segundo. Ela define quantos acessos a API recebe em cada instante. O domínio é o intervalo [0, T] do teste e a imagem vai da menor à maior taxa.',
  },
  {
    titulo: '2. Derivadas',
    latex: "r'(t)",
    texto:
      "A derivada diz com que rapidez a taxa está mudando. r'(t) > 0: a carga está subindo; r'(t) < 0: descendo; r'(t) = 0: está parada, ou num ponto de máximo ou mínimo (que dá a imagem).",
  },
  {
    titulo: '3. Integrais',
    latex: 'N = \\int_0^T r(t)\\,dt',
    texto:
      'A integral da taxa é a quantidade de requisições. A integral definida prevê o total do teste, e a primitiva N(t) agenda cada disparo: a requisição j sai no instante tⱼ em que N(tⱼ) = j.',
  },
  {
    titulo: '4. Limites',
    latex: '\\lim_{t \\to T_1^{-}} r(t) \\overset{?}{=} \\lim_{t \\to T_1^{+}} r(t)',
    texto:
      'Num teste de duas etapas, os limites laterais na troca dizem se a carga muda suavemente (os limites são iguais: transição contínua) ou dá um salto (são diferentes: o limite bilateral não existe).',
  },
];

function Agendamento({ cenario }: { cenario: CenarioConfig }) {
  const dados = useMemo(() => {
    const agenda = gerarAgenda(cenario);
    const f = criarFuncaoCarga(cenario);
    const n = agenda.instantes.length;
    const indices = n <= 12 ? [...Array(n).keys()] : [...[...Array(8).keys()], -1, n - 3, n - 2, n - 1];
    return { agenda, f, n, indices };
  }, [cenario]);
  const { agenda, f, n, indices } = dados;
  if (n === 0) return <p className="subtitulo">Este cenário não programa nenhuma requisição (⌊N⌋ = 0).</p>;
  return (
    <>
      <p className="subtitulo">
        A primitiva acumulada N(t) cresce de 0 até N = {fmt(agenda.totalPrevisto, 4)}. Como r(t) ≥ 0, N(t) nunca diminui, então cada
        equação <Formula latex="N(t_j) = j" /> tem uma solução, encontrada por bissecção. São ⌊N⌋ = {fmt(n)} disparos, de j = 0 a j ={' '}
        {fmt(n - 1)}.
      </p>
      <div className="tabela-rolagem">
        <table>
          <thead>
            <tr>
              <th className="esq">Requisição j</th>
              <th>Instante tⱼ</th>
              <th>N(tⱼ) (confere com j)</th>
              <th>Intervalo desde a anterior</th>
              <th>Taxa r(tⱼ)</th>
            </tr>
          </thead>
          <tbody>
            {indices.map((j, i) =>
              j < 0 ? (
                <tr key={`pula-${i}`}>
                  <td className="esq" colSpan={5}>
                    …
                  </td>
                </tr>
              ) : (
                <tr key={j}>
                  <td className="esq num">{j}</td>
                  <td className="num">{fmt(agenda.instantes[j], 4)} s</td>
                  <td className="num">{fmt(f.acumulado(agenda.instantes[j]), 4)}</td>
                  <td className="num">{j === 0 ? '—' : `${fmt((agenda.instantes[j] - agenda.instantes[j - 1]) * 1000, 1)} ms`}</td>
                  <td className="num">{fmt(f.taxa(agenda.instantes[j]), 3)} req/s</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className="subtitulo">
        Quando a taxa sobe, o intervalo entre disparos diminui: com r(t) req/s, os disparos ficam a cerca de 1/r(t) segundo um do outro.
      </p>
    </>
  );
}

export function TelaCalculos({ config, rascunho, aoUsar }: Props) {
  const limites = config?.limites ?? LIMITES_PADRAO;
  const [cenario, setCenario] = useState<CenarioConfig>(() => copiar(rascunho.cenario.etapas));
  const [origem, setOrigem] = useState('Cenário da Configuração');
  const resultado = useMemo(() => analisarCenario(cenario, limites), [cenario, limites]);
  const a = resultado.analise;
  const { etapas } = cenario;

  const carregar = (nome: string, novas: EtapaConfig[]) => {
    setOrigem(nome);
    setCenario(copiar(novas));
    document.getElementById('demonstracao')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const mudarEtapa = (i: number, e: EtapaConfig) => {
    setOrigem('Editado');
    setCenario({ etapas: etapas.map((x, j) => (j === i ? e : x)) });
  };
  const adicionarEtapa = () => {
    const ultima = etapas[0];
    const fim = obterPerfil(ultima.perfil).taxa(ultima.parametros, ultima.duracao);
    setOrigem('Editado');
    setCenario({
      etapas: [...etapas, { perfil: 'constante', parametros: { c: Number.isFinite(fim) ? Math.round(fim * 100) / 100 : 10 }, duracao: 5 }],
    });
  };

  return (
    <>
      <div className="cabecalho-tela">
        <div>
          <h1>Cálculos</h1>
          <p>Como cada tipo de teste usa as funções, as derivadas, as integrais e os limites estudados em Cálculo.</p>
        </div>
      </div>

      <div className="coluna">
        <div className="cartao-titulo" style={{ marginBottom: 0 }}>
          <h2>Os tipos de teste e as funções estudadas</h2>
          <span className="subtitulo">Clique em um tipo para ver o cálculo completo dele</span>
        </div>
        <div className="funcoes">
          {LISTA_PERFIS.map((p) => (
            <button key={p.tipo} type="button" className="cartao funcao-cartao" onClick={() => carregar(p.nome, [etapaPadrao(p.tipo)])}>
              <div className="tipo-teste">
                <Miniatura f={(t) => p.taxa(Object.fromEntries(p.parametros.map((d) => [d.chave, d.padrao])), t)} T={p.duracaoPadrao} />
                <div>
                  <strong>{p.nome}</strong>
                  <div className="subtitulo">{p.descricao}</div>
                </div>
              </div>
              <span className="etiqueta forte funcao-estudada">{p.funcao}</span>
              <dl className="formulas">
                <dt>Função</dt>
                <dd>
                  <Formula latex={p.formaGeral} />
                </dd>
                <dt>Derivada</dt>
                <dd>
                  <Formula latex={`r'(t) = ${p.derivadaGeral}`} />
                </dd>
                <dt>Integral</dt>
                <dd>
                  <Formula latex={`\\int r(t)\\,dt = ${p.primitivaGeral} + C`} />
                </dd>
              </dl>
              <div className="regras-funcao">
                <span>
                  <b>Regras da derivada:</b> {p.regrasDerivada.map((r) => curta(ROTULOS_REGRAS_DERIVADA[r])).join(', ')}
                </span>
                <span>
                  <b>Regras da integral:</b>{' '}
                  {p.regrasIntegral.map((r) => curta(ROTULOS_REGRAS_INTEGRAL[r])).join(', ')}
                </span>
              </div>
              <span className="ver-calculo">Ver o cálculo passo a passo →</span>
            </button>
          ))}
        </div>

        <div className="modulos">
          {MODULOS.map((m) => (
            <div className="cartao modulo" key={m.titulo}>
              <h3>{m.titulo}</h3>
              <div className="formula-destaque">
                <Formula latex={m.latex} bloco />
              </div>
              <p className="subtitulo">{m.texto}</p>
            </div>
          ))}
        </div>

        <div className="cartao-titulo" id="demonstracao" style={{ marginTop: 8, marginBottom: 0 }}>
          <h2>Demonstração passo a passo</h2>
          <span className="subtitulo">Mostrando: {origem}</span>
        </div>

        <div className="grade-config">
          <div className="coluna coluna-fixa">
            <div className="cartao">
              <h3>Partir de</h3>
              <div className="coluna" style={{ gap: 6 }}>
                <button className="botao exemplo" onClick={() => carregar('Cenário da Configuração', rascunho.cenario.etapas)}>
                  <span>Cenário da Configuração</span>
                  <span className="subtitulo">O que está montado na tela 1</span>
                </button>
                {EXEMPLOS.map((ex) => (
                  <button key={ex.nome} className="botao exemplo" onClick={() => carregar(ex.nome, ex.etapas)}>
                    <span>{ex.nome}</span>
                    <span className="subtitulo">{ex.descricao}</span>
                  </button>
                ))}
              </div>
              <p className="subtitulo" style={{ marginTop: 10 }}>
                "Transição contínua" e "Mudança brusca" têm duas etapas e mostram os limites laterais.
              </p>
            </div>

            {etapas.map((e, i) => (
              <EditorEtapa
                key={i}
                etapa={e}
                indice={i}
                total={etapas.length}
                aoMudar={(n) => mudarEtapa(i, n)}
                aoRemover={i > 0 ? () => setCenario({ etapas: etapas.slice(0, 1) }) : undefined}
              />
            ))}
            {etapas.length < limites.etapasMaximas && (
              <button className="botao" onClick={adicionarEtapa}>
                + Adicionar segunda etapa (ver os limites na transição)
              </button>
            )}
            <button className="botao primario" disabled={!resultado.valido} onClick={() => aoUsar(copiar(etapas))}>
              Usar este cenário no teste →
            </button>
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
            {a && (
              <>
                <div className="blocos">
                  <div className="bloco destaque">
                    <div className="rotulo">Total previsto (integral)</div>
                    <div className="valor">{fmt(a.totalPrevisto, 2)}</div>
                    <div className="detalhe">N = ∫ r(t) dt de 0 a {fmt(a.duracaoTotal)} s</div>
                  </div>
                  <div className="bloco">
                    <div className="rotulo">Requisições programadas</div>
                    <div className="valor">{fmt(a.totalProgramado)}</div>
                    <div className="detalhe">⌊N⌋, a parte inteira</div>
                  </div>
                  <div className="bloco">
                    <div className="rotulo">Imagem</div>
                    <div className="valor">
                      {fmt(a.taxaMinima, 1)} a {fmt(a.taxaMaxima, 1)}
                    </div>
                    <div className="detalhe">req/s, da menor à maior taxa</div>
                  </div>
                  <div className="bloco">
                    <div className="rotulo">Taxa média</div>
                    <div className="valor">{fmt(a.totalPrevisto / a.duracaoTotal, 2)}</div>
                    <div className="detalhe">N ÷ T, req/s</div>
                  </div>
                </div>

                <div className="cartao">
                  <div className="duas-colunas">
                    <GraficoTaxa curva={a.curva} transicao={a.transicao?.instante} />
                    <GraficoAcumulado curva={a.curva} transicao={a.transicao?.instante} />
                  </div>
                  <p className="subtitulo" style={{ marginTop: 8 }}>
                    À esquerda, a função r(t). À direita, sua integral acumulada N(t): a área sob r(t) até o instante t.
                  </p>
                </div>

                <MemoriaCompleta analise={a} />

                <div className="cartao">
                  <div className="cartao-titulo">
                    <h2>Do cálculo ao teste: o agendamento dos disparos</h2>
                    <span className="subtitulo">Onde a integral vira requisições de verdade</span>
                  </div>
                  <Agendamento cenario={cenario} />
                </div>

                <div className="cartao">
                  <div className="cartao-titulo">
                    <h2>Tabela por instante</h2>
                    <span className="subtitulo">A função, a derivada e a integral acumulada lado a lado</span>
                  </div>
                  <TabelaPrevisao linhas={a.tabela} etapas={a.etapas.length} />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
