import {
  num,
  ROTULOS_REGRAS_DERIVADA,
  ROTULOS_REGRAS_INTEGRAL,
  type AnaliseDetalhada,
  type AnaliseEtapa,
  type AnaliseTransicao,
  type LinhaTabela,
  type PassoCalculo,
} from '@cargalab/matematica';
import { fmt } from '../formatos';
import { Formula } from './Formula';

const ROTULOS_REGRAS: Record<string, string> = { ...ROTULOS_REGRAS_INTEGRAL, ...ROTULOS_REGRAS_DERIVADA };

function Passos({ passos }: { passos: PassoCalculo[] }) {
  return (
    <div className="passos">
      {passos.map((p, i) => (
        <div className="passo" key={i}>
          <div className="expr">
            <Formula latex={`\\displaystyle ${p.latex}`} />
          </div>
          <div className="explica">
            {p.regra && <span className="etiqueta">{ROTULOS_REGRAS[p.regra]}</span>}
            {p.explicacao}
          </div>
        </div>
      ))}
    </div>
  );
}

function Regras({ regras, tipo }: { regras: string[]; tipo: 'derivada' | 'integral' }) {
  const rotulos: Record<string, string> = tipo === 'derivada' ? ROTULOS_REGRAS_DERIVADA : ROTULOS_REGRAS_INTEGRAL;
  return (
    <div className="etiquetas">
      {regras.map((r) => (
        <span className="etiqueta" key={r}>
          {rotulos[r]}
        </span>
      ))}
    </div>
  );
}

export function MemoriaEtapa({ e, total }: { e: AnaliseEtapa; total: number }) {
  const sub = total > 1 ? `_{${e.indice + 1}}` : '';
  return (
    <div className="memoria">
      <section>
        <h3>
          {total > 1 ? `Etapa ${e.indice + 1} — ` : ''}
          {e.nome} <span className="etiqueta forte">{e.funcao}</span>
        </h3>
        <div className="formula-destaque">
          <Formula latex={`r${sub}(t) = ${e.latexTaxa}`} bloco />
        </div>
        <dl className="lista-def">
          <dt>Função estudada</dt>
          <dd>{e.funcao}</dd>
          <dt>Forma geral</dt>
          <dd>
            <Formula latex={e.formaGeral} />
          </dd>
          <dt>Tipo</dt>
          <dd>{e.classificacao}</dd>
          <dt>Domínio</dt>
          <dd>
            <Formula latex={`D = [0,\\ ${num(e.duracao)}]\\ \\text{s}`} />
            {total > 1 && (
              <span className="subtitulo">
                {' '}
                (tempo local; no teste: {fmt(e.inicio)} s a {fmt(e.fim)} s)
              </span>
            )}
          </dd>
          <dt>Imagem</dt>
          <dd>
            <Formula latex={`\\operatorname{Im} = [${num(e.imagem.min, 3)},\\ ${num(e.imagem.max, 3)}]\\ \\text{req/s}`} />
            <span className="subtitulo">
              {' '}
              mín. em t = {fmt(e.imagem.tMin, 3)} s, máx. em t = {fmt(e.imagem.tMax, 3)} s
            </span>
          </dd>
        </dl>
      </section>

      <section>
        <h4>Derivada — com que rapidez a taxa de acessos está mudando?</h4>
        <Regras regras={e.derivada.regras} tipo="derivada" />
        <Passos passos={e.derivada.passos} />
      </section>

      <section>
        <h4>Primitiva</h4>
        <Regras regras={e.primitiva.regras} tipo="integral" />
        <Passos passos={e.primitiva.passos} />
      </section>

      <section>
        <h4>Integral definida — quantidade acumulada</h4>
        <Passos passos={e.integral.passos} />
      </section>

      <section>
        <h4>Conferência numérica</h4>
        <p className="subtitulo">
          Regra de Simpson (2000 subintervalos): {fmt(e.verificacao.integralNumerica, 6)} — diferença para a primitiva:{' '}
          {e.verificacao.diferencaIntegral.toExponential(1)}. Diferença central vs. r′(t): erro relativo máximo{' '}
          {e.verificacao.diferencaDerivada.toExponential(1)}.
        </p>
      </section>
    </div>
  );
}

export function MemoriaTransicao({ tr }: { tr: AnaliseTransicao }) {
  return (
    <div className="memoria">
      <section>
        <div className={`mensagem ${tr.limiteExiste ? 'ok' : 'aviso'}`}>
          <span className="icone">{tr.limiteExiste ? '✓' : '⚠'}</span>
          <span>{tr.conclusao}</span>
        </div>
        <Passos passos={tr.passos} />
      </section>
      {tr.aproximacoes.length > 0 && (
        <section>
          <h4>Aproximações laterais</h4>
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr>
                  <th className="esq">h</th>
                  <th>r(T₁ − h)</th>
                  <th>r(T₁ + h)</th>
                </tr>
              </thead>
              <tbody>
                {tr.aproximacoes.map((a) => (
                  <tr key={a.h}>
                    <td className="num">{fmt(a.h, 3)}</td>
                    <td className="num">{fmt(a.esquerda, 4)}</td>
                    <td className="num">{fmt(a.direita, 4)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="esq">h → 0</td>
                  <td className="num">
                    <b>{fmt(tr.limiteEsquerda, 4)}</b>
                  </td>
                  <td className="num">
                    <b>{fmt(tr.limiteDireita, 4)}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export function TabelaPrevisao({ linhas, etapas }: { linhas: LinhaTabela[]; etapas: number }) {
  return (
    <div className="tabela-rolagem" style={{ maxHeight: 360 }}>
      <table>
        <thead>
          <tr>
            <th className="esq">Instante</th>
            {etapas > 1 && <th>Etapa</th>}
            <th>Taxa r(t)</th>
            <th>r′(t)</th>
            <th>Acumulado N(t)</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={`${l.t}-${l.etapa}`}>
              <td className="esq">
                <span className="num">{fmt(l.t, 2)} s</span> {l.observacao && <span className="obs">· {l.observacao}</span>}
              </td>
              {etapas > 1 && <td className="num">{l.etapa}</td>}
              <td className="num">{fmt(l.taxa, 3)} req/s</td>
              <td className="num">{fmt(l.derivada, 3)}</td>
              <td className="num">{fmt(l.acumulado, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MemoriaCompleta({ analise }: { analise: AnaliseDetalhada }) {
  return (
    <div className="coluna">
      {analise.etapas.map((e) => (
        <div className="cartao" key={e.indice}>
          <MemoriaEtapa e={e} total={analise.etapas.length} />
        </div>
      ))}
      {analise.transicao && (
        <div className="cartao">
          <h2>Limites na transição (t = {fmt(analise.transicao.instante)} s)</h2>
          <MemoriaTransicao tr={analise.transicao} />
        </div>
      )}
      <div className="cartao">
        <h2>Total do teste</h2>
        <Passos passos={analise.passosTotal} />
      </div>
    </div>
  );
}
