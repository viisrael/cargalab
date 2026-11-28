/**
 * Análise de um cenário de até duas etapas: validação, domínio e imagem,
 * derivadas, integrais definidas, limites na transição e o agendamento
 * dos disparos a partir da quantidade acumulada N(t).
 */
import { arredondar, num, numTexto } from './formatacao';
import { obterPerfil } from './perfis';
import type {
  CalculoSimbolico,
  CenarioConfig,
  DefinicaoPerfil,
  EtapaConfig,
  Limites,
  PassoCalculo,
  RegraDerivada,
  RegraIntegral,
  TipoPerfil,
} from './tipos';
import { derivadaNumerica, simpson } from './verificacao';

export const LIMITES_PADRAO: Limites = {
  duracaoMaxima: 120,
  taxaMaxima: 300,
  requisicoesMaximas: 10000,
  etapasMaximas: 2,
};

const TOLERANCIA = 1e-9;
const TOLERANCIA_LIMITE = 1e-6;

export interface AnaliseEtapa {
  indice: number;
  perfil: TipoPerfil;
  nome: string;
  /** Função estudada que modela a etapa (ver DefinicaoPerfil.funcao). */
  funcao: string;
  classificacao: string;
  formaGeral: string;
  parametros: Record<string, number>;
  /** Início e fim no tempo global do teste. */
  inicio: number;
  fim: number;
  duracao: number;
  latexTaxa: string;
  /** Domínio local da etapa: [0, duração]. */
  dominio: { inicio: number; fim: number };
  imagem: { min: number; max: number; tMin: number; tMax: number };
  derivada: CalculoSimbolico<RegraDerivada>;
  primitiva: CalculoSimbolico<RegraIntegral>;
  integral: { valor: number; primitivaNoFim: number; primitivaNoInicio: number; passos: PassoCalculo[] };
  verificacao: { integralNumerica: number; diferencaIntegral: number; diferencaDerivada: number };
}

export interface AproximacaoLimite {
  h: number;
  esquerda: number;
  direita: number;
}

export interface AnaliseTransicao {
  instante: number;
  limiteEsquerda: number;
  limiteDireita: number;
  /** Valor da função no ponto (por convenção, pertence à segunda etapa). */
  valorNoPonto: number;
  limiteExiste: boolean;
  continua: boolean;
  salto: number;
  aproximacoes: AproximacaoLimite[];
  passos: PassoCalculo[];
  conclusao: string;
}

export interface LinhaTabela {
  t: number;
  etapa: number;
  taxa: number;
  derivada: number;
  acumulado: number;
  observacao?: string;
}

export interface PontoCurva {
  t: number;
  taxa: number;
  acumulado: number;
}

export interface AnaliseDetalhada {
  duracaoTotal: number;
  etapas: AnaliseEtapa[];
  transicao: AnaliseTransicao | null;
  /** Valor exato da integral sobre todo o teste. */
  totalPrevisto: number;
  /** Quantidade inteira de requisições que será programada: ⌊N⌋. */
  totalProgramado: number;
  taxaMinima: number;
  taxaMaxima: number;
  tabela: LinhaTabela[];
  curva: PontoCurva[];
  passosTotal: PassoCalculo[];
}

export interface ResultadoAnalise {
  valido: boolean;
  erros: string[];
  avisos: string[];
  analise: AnaliseDetalhada | null;
}

// ---------------------------------------------------------------------------
// Função global por partes
// ---------------------------------------------------------------------------

interface EtapaResolvida {
  def: DefinicaoPerfil;
  config: EtapaConfig;
  inicio: number;
  fim: number;
  /** Requisições acumuladas antes do início desta etapa. */
  acumuladoAntes: number;
  /** ∫ da etapa. */
  total: number;
}

export interface FuncaoCarga {
  duracaoTotal: number;
  etapas: EtapaResolvida[];
  /** Índice da etapa que contém o instante t (t = T₁ pertence à segunda). */
  etapaEm(t: number): number;
  taxa(t: number): number;
  derivada(t: number): number;
  /** N(t) = ∫₀ᵗ r(s) ds. */
  acumulado(t: number): number;
}

export function criarFuncaoCarga(cenario: CenarioConfig): FuncaoCarga {
  let inicio = 0;
  let acumuladoAntes = 0;
  const etapas: EtapaResolvida[] = cenario.etapas.map((config) => {
    const def = obterPerfil(config.perfil);
    const p = config.parametros;
    const total = def.primitiva(p, config.duracao) - def.primitiva(p, 0);
    const r: EtapaResolvida = { def, config, inicio, fim: inicio + config.duracao, acumuladoAntes, total };
    inicio += config.duracao;
    acumuladoAntes += total;
    return r;
  });
  const duracaoTotal = inicio;

  const etapaEm = (t: number) => {
    for (let i = 0; i < etapas.length - 1; i++) if (t < etapas[i].fim) return i;
    return etapas.length - 1;
  };
  const local = (t: number) => {
    const i = etapaEm(t);
    const e = etapas[i];
    return { e, tau: Math.min(Math.max(t - e.inicio, 0), e.config.duracao) };
  };

  return {
    duracaoTotal,
    etapas,
    etapaEm,
    taxa(t) {
      const { e, tau } = local(t);
      return e.def.taxa(e.config.parametros, tau);
    },
    derivada(t) {
      const { e, tau } = local(t);
      return e.def.derivada(e.config.parametros, tau);
    },
    acumulado(t) {
      if (t <= 0) return 0;
      if (t >= duracaoTotal) return acumuladoAntes;
      const { e, tau } = local(t);
      const p = e.config.parametros;
      return e.acumuladoAntes + e.def.primitiva(p, tau) - e.def.primitiva(p, 0);
    },
  };
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

function validarEstrutura(cenario: CenarioConfig, limites: Limites): string[] {
  const erros: string[] = [];
  if (!cenario || !Array.isArray(cenario.etapas) || cenario.etapas.length === 0) {
    return ['O cenário precisa ter pelo menos uma etapa.'];
  }
  if (cenario.etapas.length > limites.etapasMaximas) {
    erros.push(`O cenário pode ter no máximo ${limites.etapasMaximas} etapas.`);
  }
  let duracaoTotal = 0;
  cenario.etapas.forEach((etapa, i) => {
    const rotulo = `Etapa ${i + 1}`;
    let def: DefinicaoPerfil;
    try {
      def = obterPerfil(etapa.perfil);
    } catch {
      erros.push(`${rotulo}: perfil desconhecido "${etapa.perfil}".`);
      return;
    }
    if (!Number.isFinite(etapa.duracao) || etapa.duracao <= 0) {
      erros.push(`${rotulo}: a duração deve ser maior que zero.`);
    } else {
      duracaoTotal += etapa.duracao;
    }
    for (const e of def.validar(etapa.parametros ?? {})) erros.push(`${rotulo}: ${e}`);
  });
  if (duracaoTotal > limites.duracaoMaxima) {
    erros.push(`A duração total (${num(duracaoTotal)} s) ultrapassa o limite de ${limites.duracaoMaxima} s.`);
  }
  return erros;
}

// ---------------------------------------------------------------------------
// Análise
// ---------------------------------------------------------------------------

function analisarEtapa(e: EtapaResolvida, indice: number): AnaliseEtapa {
  const { def, config } = e;
  const p = config.parametros;
  const T = config.duracao;

  // Imagem: os extremos de uma função contínua em [0, T] ocorrem nas
  // extremidades ou nos pontos críticos (r'(t) = 0).
  const candidatos = [0, T, ...def.pontosCriticos(p, T)];
  let min = Infinity;
  let max = -Infinity;
  let tMin = 0;
  let tMax = 0;
  for (const t of candidatos) {
    const v = def.taxa(p, t);
    if (v < min) [min, tMin] = [v, t];
    if (v > max) [max, tMax] = [v, t];
  }

  const F0 = def.primitiva(p, 0);
  const FT = def.primitiva(p, T);
  const valor = FT - F0;
  const sub = `_{${indice + 1}}`;

  const passosIntegral: PassoCalculo[] = [
    {
      latex: `N${sub} = \\int_{0}^{${num(T)}} \\left(${def.latexTaxa(p)}\\right)dt`,
      explicacao: 'A integral definida da taxa dá a quantidade acumulada de requisições na etapa.',
    },
    {
      latex: `= \\left[${def.latexPrimitiva(p)}\\right]_{0}^{${num(T)}}`,
      explicacao: 'Teorema Fundamental do Cálculo: avaliamos a primitiva nos extremos.',
    },
    {
      latex: `= R(${num(T)}) - R(0) = ${num(FT)} - ${F0 < 0 ? `\\left(${num(F0)}\\right)` : num(F0)} = ${num(valor)}`,
      explicacao: `Na etapa ${indice + 1} são previstas ${numTexto(valor, 2)} requisições.`,
    },
  ];

  // Conferência numérica: Simpson para a integral e diferença central para a derivada.
  const integralNumerica = simpson((t) => def.taxa(p, t), 0, T, 2000);
  let diferencaDerivada = 0;
  for (let k = 1; k <= 9; k++) {
    const t = (T * k) / 10;
    const d = Math.abs(derivadaNumerica((s) => def.taxa(p, s), t) - def.derivada(p, t));
    diferencaDerivada = Math.max(diferencaDerivada, d / Math.max(1, Math.abs(def.derivada(p, t))));
  }

  return {
    indice,
    perfil: def.tipo,
    nome: def.nome,
    funcao: def.funcao,
    classificacao: def.classificar(p),
    formaGeral: def.formaGeral,
    parametros: { ...p },
    inicio: e.inicio,
    fim: e.fim,
    duracao: T,
    latexTaxa: def.latexTaxa(p),
    dominio: { inicio: 0, fim: T },
    imagem: { min, max, tMin, tMax },
    derivada: def.calcularDerivada(p),
    primitiva: def.calcularPrimitiva(p),
    integral: { valor, primitivaNoFim: FT, primitivaNoInicio: F0, passos: passosIntegral },
    verificacao: { integralNumerica, diferencaIntegral: Math.abs(integralNumerica - valor), diferencaDerivada },
  };
}

function analisarTransicao(funcao: FuncaoCarga): AnaliseTransicao {
  const [e1, e2] = funcao.etapas;
  const T1 = e1.fim;
  const p1 = e1.config.parametros;
  const p2 = e2.config.parametros;
  // Cada etapa é contínua no seu intervalo, então os limites laterais são os valores nas pontas.
  const esquerda = e1.def.taxa(p1, e1.config.duracao);
  const direita = e2.def.taxa(p2, 0);
  const salto = direita - esquerda;
  const existe = Math.abs(salto) <= TOLERANCIA_LIMITE * Math.max(1, Math.abs(esquerda), Math.abs(direita));

  const hMax = Math.min(e1.config.duracao, e2.config.duracao);
  const aproximacoes = [1, 0.1, 0.01, 0.001]
    .filter((h) => h < hMax)
    .map((h) => ({
      h,
      esquerda: e1.def.taxa(p1, e1.config.duracao - h),
      direita: e2.def.taxa(p2, h),
    }));

  const T = num(T1);
  const passos: PassoCalculo[] = [
    {
      latex: `\\lim_{t \\to ${T}^{-}} r(t) = \\lim_{t \\to ${T}^{-}} \\left(${e1.def.latexTaxa(p1)}\\right) = ${num(esquerda)}`,
      explicacao: 'Limite lateral à esquerda: aproximando-se pelo fim da etapa 1.',
    },
    {
      latex: `\\lim_{t \\to ${T}^{+}} r(t) = \\lim_{\\tau \\to 0^{+}} r_{2}(\\tau) = r_{2}(0) = ${num(direita)}, \\quad r_{2}(\\tau) = ${e2.def.latexTaxa(p2).replace(/(?<![a-z\\])t(?![a-z])/g, '\\tau')}`,
      explicacao: `Limite lateral à direita: a etapa 2 usa o tempo local τ = t − ${numTexto(T1, 2)}.`,
    },
  ];
  let conclusao: string;
  if (existe) {
    passos.push({
      latex: `\\lim_{t \\to ${T}^{-}} r(t) = \\lim_{t \\to ${T}^{+}} r(t) = ${num(esquerda)} \\;\\Rightarrow\\; \\lim_{t \\to ${T}} r(t) = ${num(esquerda)} = r(${T})`,
      explicacao: 'Os limites laterais coincidem: o limite existe e a carga é contínua na transição.',
    });
    conclusao = `Transição contínua: os limites laterais coincidem em ${numTexto(esquerda, 2)} req/s.`;
  } else {
    passos.push({
      latex: `\\lim_{t \\to ${T}^{-}} r(t) = ${num(esquerda)} \\neq ${num(direita)} = \\lim_{t \\to ${T}^{+}} r(t) \\;\\Rightarrow\\; \\nexists \\lim_{t \\to ${T}} r(t)`,
      explicacao: 'Os limites laterais são diferentes: o limite bilateral não existe (descontinuidade de salto).',
    });
    passos.push({
      latex: `\\Delta r = ${num(direita)} - ${num(esquerda)} = ${num(salto)}\\ \\text{req/s}`,
      explicacao: 'Tamanho do salto de carga aplicado à API.',
    });
    conclusao = `Mudança brusca: a taxa salta de ${numTexto(esquerda, 2)} para ${numTexto(direita, 2)} req/s; o limite bilateral não existe.`;
  }

  return {
    instante: T1,
    limiteEsquerda: esquerda,
    limiteDireita: direita,
    valorNoPonto: direita,
    limiteExiste: existe,
    continua: existe,
    salto: existe ? 0 : salto,
    aproximacoes,
    passos,
    conclusao,
  };
}

function passoTabela(T: number): number {
  if (T <= 20) return 1;
  if (T <= 60) return 5;
  return 10;
}

function montarTabela(funcao: FuncaoCarga): LinhaTabela[] {
  const T = funcao.duracaoTotal;
  const passo = passoTabela(T);
  const instantes = new Set<number>();
  for (let t = 0; t < T - TOLERANCIA; t += passo) instantes.add(arredondar(t, 6));
  instantes.add(T);
  if (funcao.etapas.length > 1) instantes.add(funcao.etapas[0].fim);
  return [...instantes]
    .sort((a, b) => a - b)
    .map((t) => {
      const linha: LinhaTabela = {
        t,
        etapa: funcao.etapaEm(t) + 1,
        taxa: funcao.taxa(t),
        derivada: funcao.derivada(t),
        acumulado: funcao.acumulado(t),
      };
      if (funcao.etapas.length > 1 && t === funcao.etapas[0].fim) linha.observacao = 'Transição entre etapas';
      if (t === 0) linha.observacao = 'Início';
      if (t === T) linha.observacao = 'Fim';
      return linha;
    });
}

function montarCurva(funcao: FuncaoCarga, pontosPorEtapa = 120): PontoCurva[] {
  const curva: PontoCurva[] = [];
  for (const e of funcao.etapas) {
    const p = e.config.parametros;
    const T = e.config.duracao;
    const extras = e.def.pontosCriticos(p, T);
    const locais = new Set<number>(extras);
    for (let k = 0; k <= pontosPorEtapa; k++) locais.add((T * k) / pontosPorEtapa);
    for (const tau of [...locais].sort((a, b) => a - b)) {
      curva.push({
        t: e.inicio + tau,
        taxa: e.def.taxa(p, tau),
        acumulado: e.acumuladoAntes + e.def.primitiva(p, tau) - e.def.primitiva(p, 0),
      });
    }
  }
  return curva;
}

export function analisarCenario(cenario: CenarioConfig, limites: Limites = LIMITES_PADRAO): ResultadoAnalise {
  const erros = validarEstrutura(cenario, limites);
  if (erros.length > 0) return { valido: false, erros, avisos: [], analise: null };

  const avisos: string[] = [];
  const funcao = criarFuncaoCarga(cenario);
  const etapas = funcao.etapas.map(analisarEtapa);

  for (const e of etapas) {
    const rotulo = `Etapa ${e.indice + 1}`;
    if (e.imagem.min < -TOLERANCIA) {
      erros.push(
        `${rotulo}: a taxa fica negativa (mínimo ${numTexto(e.imagem.min, 2)} req/s em t = ${numTexto(e.imagem.tMin, 2)} s). Ajuste os parâmetros para manter r(t) ≥ 0.`,
      );
    }
    if (e.imagem.max > limites.taxaMaxima) {
      erros.push(`${rotulo}: a taxa máxima (${numTexto(e.imagem.max, 1)} req/s) ultrapassa o limite de ${limites.taxaMaxima} req/s.`);
    }
  }

  const totalPrevisto = funcao.etapas.reduce((s, e) => s + e.total, 0);
  const totalProgramado = Math.max(0, Math.floor(totalPrevisto + TOLERANCIA));
  if (totalProgramado > limites.requisicoesMaximas) {
    erros.push(`O teste programaria ${totalProgramado} requisições; o limite é ${limites.requisicoesMaximas}.`);
  }
  if (erros.length === 0 && totalProgramado === 0) {
    erros.push('A integral da taxa é menor que 1: nenhuma requisição seria programada.');
  }
  if (totalPrevisto - totalProgramado > TOLERANCIA && erros.length === 0) {
    avisos.push(
      `A integral vale ${numTexto(totalPrevisto, 4)}; como só se envia um número inteiro de requisições, serão programadas ⌊N⌋ = ${totalProgramado}.`,
    );
  }

  const transicao = funcao.etapas.length === 2 ? analisarTransicao(funcao) : null;

  const passosTotal: PassoCalculo[] =
    etapas.length === 1
      ? [{ latex: `N = N_{1} = ${num(totalPrevisto)}`, explicacao: 'Total previsto para o teste.' }]
      : [
          {
            latex: `N = \\int_{0}^{${num(funcao.duracaoTotal)}} r(t)\\,dt = N_{1} + N_{2} = ${num(etapas[0].integral.valor)} + ${num(etapas[1].integral.valor)} = ${num(totalPrevisto)}`,
            explicacao: 'A integral sobre o teste inteiro é a soma das integrais de cada etapa (aditividade).',
          },
        ];
  passosTotal.push({
    latex: `\\text{programadas} = \\lfloor N \\rfloor = ${totalProgramado}`,
    explicacao: 'Quantidade inteira de requisições que o gerador deverá iniciar.',
  });

  return {
    valido: erros.length === 0,
    erros,
    avisos,
    analise: {
      duracaoTotal: funcao.duracaoTotal,
      etapas,
      transicao,
      totalPrevisto,
      totalProgramado,
      taxaMinima: Math.min(...etapas.map((e) => e.imagem.min)),
      taxaMaxima: Math.max(...etapas.map((e) => e.imagem.max)),
      tabela: montarTabela(funcao),
      curva: montarCurva(funcao),
      passosTotal,
    },
  };
}

// ---------------------------------------------------------------------------
// Agendamento
// ---------------------------------------------------------------------------

export interface Agenda {
  /** Instante programado (s) de cada requisição, em ordem crescente. */
  instantes: number[];
  /** Etapa (0 ou 1) de cada requisição. */
  etapas: number[];
  totalPrevisto: number;
  duracaoTotal: number;
}

/**
 * A j-ésima requisição (j = 0, 1, …, ⌊N⌋ − 1) é programada no instante tⱼ
 * em que a quantidade acumulada atinge j: N(tⱼ) = j. Como r(t) ≥ 0, N(t) é
 * não decrescente e tⱼ é encontrado por bissecção.
 */
export function gerarAgenda(cenario: CenarioConfig, limites: Limites = LIMITES_PADRAO): Agenda {
  const resultado = analisarCenario(cenario, limites);
  if (!resultado.valido || !resultado.analise) {
    throw new Error(`Cenário inválido: ${resultado.erros.join(' ')}`);
  }
  const funcao = criarFuncaoCarga(cenario);
  const total = resultado.analise.totalProgramado;
  const T = funcao.duracaoTotal;
  const instantes: number[] = new Array(total);
  const etapas: number[] = new Array(total);
  let inferior = 0;
  for (let j = 0; j < total; j++) {
    let lo = inferior;
    let hi = T;
    if (funcao.acumulado(lo) < j) {
      for (let it = 0; it < 64 && hi - lo > 1e-9; it++) {
        const meio = (lo + hi) / 2;
        if (funcao.acumulado(meio) >= j) hi = meio;
        else lo = meio;
      }
      lo = hi;
    }
    instantes[j] = lo;
    etapas[j] = funcao.etapaEm(lo);
    inferior = lo;
  }
  return { instantes, etapas, totalPrevisto: resultado.analise.totalPrevisto, duracaoTotal: T };
}

/** Quantidade de disparos programados em cada segundo [s, s+1). */
export function programadasPorSegundo(agenda: Agenda): number[] {
  const segundos = Math.ceil(agenda.duracaoTotal - TOLERANCIA);
  const contagem = new Array(Math.max(segundos, 1)).fill(0);
  for (const t of agenda.instantes) contagem[Math.min(Math.floor(t + TOLERANCIA), contagem.length - 1)]++;
  return contagem;
}
