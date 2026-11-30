/**
 * Gráficos do CargaLab (Recharts). Cada gráfico tem um único eixo y;
 * medidas de escalas diferentes ficam em gráficos separados.
 */
import type { ReactNode } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import type { PontoCurva } from '@cargalab/matematica';
import { fmt } from '../formatos';
import type { SegundoSerie } from '../tipos';

const EIXO = { stroke: 'var(--borda-forte)', tickLine: false, tick: { fill: 'var(--texto-3)', fontSize: 11 } } as const;
const GRADE = <CartesianGrid stroke="var(--grade)" vertical={false} />;

interface ItemLegenda {
  cor: string;
  rotulo: string;
  tipo?: 'linha' | 'bloco';
}

export function Legenda({ itens }: { itens: ItemLegenda[] }) {
  return (
    <div className="legenda">
      {itens.map((i) => (
        <span key={i.rotulo}>
          {i.tipo === 'linha' ? (
            <i className="linha-leg" style={{ background: i.cor }} />
          ) : (
            <i className="marcador" style={{ background: i.cor }} />
          )}
          {i.rotulo}
        </span>
      ))}
    </div>
  );
}

function Moldura({ titulo, legenda, children }: { titulo: string; legenda?: ItemLegenda[]; children: ReactNode }) {
  return (
    <figure className="grafico" style={{ margin: 0 }}>
      <div className="grafico-titulo">
        <h3>{titulo}</h3>
        {legenda && legenda.length > 0 && <Legenda itens={legenda} />}
      </div>
      {children}
    </figure>
  );
}

type Linha = { rotulo: string; chave: string; unidade?: string; casas?: number };

function dica(titulo: (x: number) => string, linhas: Linha[]) {
  return function Dica({ active, payload, label }: TooltipProps<number, string>) {
    if (!active || !payload?.length) return null;
    const dados = payload[0].payload as Record<string, number | null>;
    const x = (typeof label === 'number' ? label : (dados.t ?? dados.segundo)) as number;
    return (
      <div className="dica-grafico">
        <div className="t">{titulo(x)}</div>
        {linhas.map((l) => (
          <div className="l" key={l.chave}>
            <span>{l.rotulo}</span>
            <b>
              {dados[l.chave] === null || dados[l.chave] === undefined ? '—' : fmt(dados[l.chave] as number, l.casas ?? 2)}
              {l.unidade ? ` ${l.unidade}` : ''}
            </b>
          </div>
        ))}
      </div>
    );
  };
}

const rotuloTempo = (t: number) => `t = ${fmt(t, 2)} s`;
const rotuloSegundo = (s: number) => `Segundo ${s} → ${s + 1}`;

// ---------------------------------------------------------------- previsão

export function GraficoTaxa({ curva, transicao, altura = 220 }: { curva: PontoCurva[]; transicao?: number | null; altura?: number }) {
  const T = curva.at(-1)?.t ?? 1;
  return (
    <Moldura titulo="Taxa programada r(t) (req/s)">
      <ResponsiveContainer width="100%" height={altura}>
        <LineChart data={curva} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
          {GRADE}
          <XAxis dataKey="t" type="number" domain={[0, T]} {...EIXO} tickFormatter={(v) => `${fmt(v, 1)} s`} />
          <YAxis {...EIXO} axisLine={false} tickFormatter={(v) => fmt(v, 1)} domain={[0, 'auto']} />
          {transicao != null && <ReferenceLine x={transicao} stroke="var(--texto-3)" strokeDasharray="4 4" />}
          <Tooltip
            content={dica(rotuloTempo, [
              { rotulo: 'r(t)', chave: 'taxa', unidade: 'req/s' },
              { rotulo: 'N(t)', chave: 'acumulado' },
            ])}
            cursor={{ stroke: 'var(--borda-forte)' }}
          />
          <Line type="linear" dataKey="taxa" stroke="var(--serie-1)" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: 'var(--superficie)', strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </Moldura>
  );
}

export function GraficoAcumulado({ curva, transicao, altura = 220 }: { curva: PontoCurva[]; transicao?: number | null; altura?: number }) {
  const T = curva.at(-1)?.t ?? 1;
  return (
    <Moldura titulo="Quantidade acumulada N(t) = ∫ r(s) ds">
      <ResponsiveContainer width="100%" height={altura}>
        <ComposedChart data={curva} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
          {GRADE}
          <XAxis dataKey="t" type="number" domain={[0, T]} {...EIXO} tickFormatter={(v) => `${fmt(v, 1)} s`} />
          <YAxis {...EIXO} axisLine={false} tickFormatter={(v) => fmt(v, 0)} />
          {transicao != null && <ReferenceLine x={transicao} stroke="var(--texto-3)" strokeDasharray="4 4" />}
          <Tooltip
            content={dica(rotuloTempo, [
              { rotulo: 'N(t)', chave: 'acumulado' },
              { rotulo: 'r(t)', chave: 'taxa', unidade: 'req/s' },
            ])}
            cursor={{ stroke: 'var(--borda-forte)' }}
          />
          <Area type="linear" dataKey="acumulado" stroke="var(--serie-1)" strokeWidth={2} fill="var(--serie-1)" fillOpacity={0.12} isAnimationActive={false} activeDot={{ r: 4, stroke: 'var(--superficie)', strokeWidth: 2 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </Moldura>
  );
}

// ---------------------------------------------------------------- execução e resultados

export function GraficoProgramadaEnviada({ serie, altura = 240 }: { serie: SegundoSerie[]; altura?: number }) {
  const legenda: ItemLegenda[] = [
    { cor: 'var(--serie-1)', rotulo: 'Programadas' },
    { cor: 'var(--serie-2)', rotulo: 'Enviadas' },
  ];
  return (
    <Moldura titulo="Carga programada × disparos realizados (por segundo)" legenda={legenda}>
      <ResponsiveContainer width="100%" height={altura}>
        <BarChart data={serie} margin={{ top: 8, right: 12, bottom: 4, left: -8 }} barGap={2} barCategoryGap="18%">
          {GRADE}
          <XAxis dataKey="segundo" {...EIXO} tickFormatter={(v) => `${v}s`} />
          <YAxis {...EIXO} axisLine={false} allowDecimals={false} />
          <Tooltip
            content={dica(rotuloSegundo, [
              { rotulo: 'Programadas', chave: 'programadas' },
              { rotulo: 'Enviadas', chave: 'enviadas' },
              { rotulo: 'Não enviadas', chave: 'naoEnviadas' },
              { rotulo: 'Pico simultâneas', chave: 'picoEmAndamento' },
            ])}
            cursor={{ fill: 'var(--superficie-2)' }}
          />
          <Bar dataKey="programadas" fill="var(--serie-1)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="enviadas" fill="var(--serie-2)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </Moldura>
  );
}

export const CORES_DESFECHO = {
  sucessos: 'var(--bom)',
  falhasHttp: 'var(--critico)',
  timeouts: 'var(--serio)',
  errosConexao: 'var(--alerta)',
  naoEnviadas: 'var(--neutro)',
  canceladas: 'var(--neutro-2)',
} as const;

export const ROTULOS_DESFECHO = {
  sucessos: 'Sucessos',
  falhasHttp: 'Falhas HTTP',
  timeouts: 'Timeouts',
  errosConexao: 'Erros de conexão',
  naoEnviadas: 'Não enviadas',
  canceladas: 'Canceladas',
} as const;

export function GraficoDesfechos({ serie, altura = 240 }: { serie: SegundoSerie[]; altura?: number }) {
  const chaves = (Object.keys(CORES_DESFECHO) as (keyof typeof CORES_DESFECHO)[]).filter((k) =>
    serie.some((s) => s[k] > 0),
  );
  return (
    <Moldura
      titulo="O que aconteceu com cada disparo (pelo segundo de envio)"
      legenda={chaves.map((k) => ({ cor: CORES_DESFECHO[k], rotulo: ROTULOS_DESFECHO[k] }))}
    >
      <ResponsiveContainer width="100%" height={altura}>
        <BarChart data={serie} margin={{ top: 8, right: 12, bottom: 4, left: -8 }} barCategoryGap="18%">
          {GRADE}
          <XAxis dataKey="segundo" {...EIXO} tickFormatter={(v) => `${v}s`} />
          <YAxis {...EIXO} axisLine={false} allowDecimals={false} />
          <Tooltip
            content={dica(
              rotuloSegundo,
              chaves.map((k) => ({ rotulo: ROTULOS_DESFECHO[k], chave: k })),
            )}
            cursor={{ fill: 'var(--superficie-2)' }}
          />
          {chaves.map((k) => (
            <Bar key={k} dataKey={k} stackId="d" fill={CORES_DESFECHO[k]} stroke="var(--superficie)" strokeWidth={1} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </Moldura>
  );
}

export function GraficoLatencia({ serie, altura = 220 }: { serie: SegundoSerie[]; altura?: number }) {
  const legenda: ItemLegenda[] = [
    { cor: 'var(--serie-1)', rotulo: 'Média', tipo: 'linha' },
    { cor: 'var(--serie-2)', rotulo: 'p95', tipo: 'linha' },
  ];
  return (
    <Moldura titulo="Tempo de resposta das respostas HTTP (ms)" legenda={legenda}>
      <ResponsiveContainer width="100%" height={altura}>
        <LineChart data={serie} margin={{ top: 8, right: 12, bottom: 4, left: -4 }}>
          {GRADE}
          <XAxis dataKey="segundo" {...EIXO} tickFormatter={(v) => `${v}s`} />
          <YAxis {...EIXO} axisLine={false} tickFormatter={(v) => fmt(v, 0)} />
          <Tooltip
            content={dica(rotuloSegundo, [
              { rotulo: 'Média', chave: 'latenciaMediaMs', unidade: 'ms', casas: 1 },
              { rotulo: 'p95', chave: 'latenciaP95Ms', unidade: 'ms', casas: 1 },
            ])}
            cursor={{ stroke: 'var(--borda-forte)' }}
          />
          <Line type="monotone" dataKey="latenciaMediaMs" stroke="var(--serie-1)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} activeDot={{ r: 4, stroke: 'var(--superficie)', strokeWidth: 2 }} />
          <Line type="monotone" dataKey="latenciaP95Ms" stroke="var(--serie-2)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} activeDot={{ r: 4, stroke: 'var(--superficie)', strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </Moldura>
  );
}

export function GraficoSimultaneas({ serie, altura = 200 }: { serie: SegundoSerie[]; altura?: number }) {
  const temFila = serie.some((s) => (s.filaDemo ?? 0) > 0);
  return (
    <div className={temFila ? 'duas-colunas' : ''}>
      <Moldura titulo="Pico de requisições em andamento">
        <ResponsiveContainer width="100%" height={altura}>
          <BarChart data={serie} margin={{ top: 8, right: 12, bottom: 4, left: -8 }} barCategoryGap="18%">
            {GRADE}
            <XAxis dataKey="segundo" {...EIXO} tickFormatter={(v) => `${v}s`} />
            <YAxis {...EIXO} axisLine={false} allowDecimals={false} />
            <Tooltip content={dica(rotuloSegundo, [{ rotulo: 'Em andamento (pico)', chave: 'picoEmAndamento' }])} cursor={{ fill: 'var(--superficie-2)' }} />
            <Bar dataKey="picoEmAndamento" fill="var(--serie-1)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </Moldura>
      {temFila && (
        <Moldura titulo="Fila na API de demonstração (maior no segundo)">
          <ResponsiveContainer width="100%" height={altura}>
            <BarChart data={serie} margin={{ top: 8, right: 12, bottom: 4, left: -8 }} barCategoryGap="18%">
              {GRADE}
              <XAxis dataKey="segundo" {...EIXO} tickFormatter={(v) => `${v}s`} />
              <YAxis {...EIXO} axisLine={false} allowDecimals={false} />
              <Tooltip content={dica(rotuloSegundo, [{ rotulo: 'Aguardando na fila', chave: 'filaDemo' }])} cursor={{ fill: 'var(--superficie-2)' }} />
              <Bar dataKey="filaDemo" fill="var(--serie-3)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </Moldura>
      )}
    </div>
  );
}

/** Miniatura da forma da função, usada nos botões de perfil. */
export function Miniatura({ f, T }: { f: (t: number) => number; T: number }) {
  const n = 40;
  const pts = Array.from({ length: n + 1 }, (_, i) => [(T * i) / n, f((T * i) / n)] as const);
  const ys = pts.map((p) => p[1]);
  const min = Math.min(0, ...ys);
  const max = Math.max(...ys, min + 1e-9);
  const d = pts
    .map(([t, y], i) => `${i ? 'L' : 'M'}${((t / T) * 56 + 2).toFixed(1)},${(22 - ((y - min) / (max - min)) * 18).toFixed(1)}`)
    .join(' ');
  return (
    <svg width="60" height="24" viewBox="0 0 60 24" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--serie-1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
