/**
 * Os seis perfis de carga. Cada um traz a função r(t), sua derivada e sua
 * primitiva calculadas pelas regras do Cálculo, além do desenvolvimento
 * passo a passo em LaTeX (a "memória de cálculo").
 */
import { kt, num, numTexto, parenteses, somaTermos } from './formatacao';
import type { DefinicaoPerfil, Parametros, TipoPerfil } from './tipos';

const SEN = '\\operatorname{sen}';

function exigirFinitos(p: Parametros, chaves: string[]): string[] {
  return chaves
    .filter((c) => typeof p[c] !== 'number' || !Number.isFinite(p[c]))
    .map((c) => `O parâmetro ${c} precisa ser um número.`);
}

// ---------------------------------------------------------------------------
// 1. Constante: r(t) = c
// ---------------------------------------------------------------------------
const constante: DefinicaoPerfil = {
  tipo: 'constante',
  nome: 'Carga constante',
  descricao: 'Mantém a mesma taxa de acessos durante todo o intervalo.',
  funcao: 'Função constante',
  formaGeral: 'r(t) = c',
  derivadaGeral: '0',
  primitivaGeral: 'ct',
  regrasDerivada: ['constante'],
  regrasIntegral: ['constante'],
  duracaoPadrao: 10,
  parametros: [
    { chave: 'c', simbolo: 'c', rotulo: 'Taxa', unidade: 'req/s', padrao: 10, passo: 1, descricao: 'Taxa fixa de requisições por segundo.' },
  ],
  classificar: () => 'Função constante (polinomial de grau 0)',
  validar: (p) => exigirFinitos(p, ['c']),
  taxa: (p) => p.c,
  derivada: () => 0,
  primitiva: (p, t) => p.c * t,
  pontosCriticos: () => [],
  latexTaxa: (p) => num(p.c),
  latexPrimitiva: (p) => somaTermos([{ coef: p.c, corpo: 't' }]),
  calcularDerivada: (p) => ({
    resultado: '0',
    regras: ['constante'],
    passos: [
      {
        latex: `r'(t) = \\frac{d}{dt}\\left(${num(p.c)}\\right) = 0`,
        regra: 'constante',
        explicacao: 'A derivada de uma constante é zero: a taxa não muda com o tempo.',
      },
    ],
  }),
  calcularPrimitiva: (p) => ({
    resultado: `${somaTermos([{ coef: p.c, corpo: 't' }])} + C`,
    regras: ['constante'],
    passos: [
      {
        latex: `\\int ${num(p.c)}\\,dt = ${somaTermos([{ coef: p.c, corpo: 't' }])} + C`,
        regra: 'constante',
        explicacao: 'A integral de uma constante k é k·t + C.',
      },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 2. Afim: r(t) = a + bt
// ---------------------------------------------------------------------------
const afim: DefinicaoPerfil = {
  tipo: 'afim',
  nome: 'Crescimento gradual',
  descricao: 'Aumenta (ou diminui) a taxa a um ritmo fixo por segundo.',
  funcao: 'Função afim (1º grau)',
  formaGeral: 'r(t) = a + bt',
  derivadaGeral: 'b',
  primitivaGeral: 'at + \\frac{b}{2}t^{2}',
  regrasDerivada: ['soma', 'constante', 'potencia'],
  regrasIntegral: ['soma', 'constante', 'potencia'],
  duracaoPadrao: 10,
  parametros: [
    { chave: 'a', simbolo: 'a', rotulo: 'Taxa inicial', unidade: 'req/s', padrao: 5, passo: 1, descricao: 'Taxa no instante t = 0.' },
    { chave: 'b', simbolo: 'b', rotulo: 'Aumento por segundo', unidade: 'req/s²', padrao: 2, passo: 0.5, descricao: 'Quanto a taxa cresce a cada segundo.' },
  ],
  classificar: (p) =>
    p.b === 0
      ? 'Função afim com b = 0 (equivale a uma constante)'
      : `Função afim ${p.b > 0 ? 'crescente' : 'decrescente'} (polinomial de grau 1)`,
  validar: (p) => exigirFinitos(p, ['a', 'b']),
  taxa: (p, t) => p.a + p.b * t,
  derivada: (p) => p.b,
  primitiva: (p, t) => p.a * t + (p.b * t * t) / 2,
  pontosCriticos: () => [],
  latexTaxa: (p) => somaTermos([{ coef: p.a, corpo: '' }, { coef: p.b, corpo: 't' }]),
  latexPrimitiva: (p) => somaTermos([{ coef: p.a, corpo: 't' }, { coef: p.b / 2, corpo: 't^{2}' }]),
  calcularDerivada: (p) => ({
    resultado: num(p.b),
    regras: ['soma', 'constante', 'potencia'],
    passos: [
      {
        latex: `r'(t) = \\frac{d}{dt}\\left(${num(p.a)}\\right) + \\frac{d}{dt}\\left(${num(p.b)}t\\right)`,
        regra: 'soma',
        explicacao: 'A derivada da soma é a soma das derivadas.',
      },
      {
        latex: `\\frac{d}{dt}\\left(${num(p.a)}\\right) = 0`,
        regra: 'constante',
        explicacao: 'A derivada do termo constante é zero.',
      },
      {
        latex: `\\frac{d}{dt}\\left(${num(p.b)}t^{1}\\right) = ${parenteses(p.b)}\\cdot 1\\cdot t^{0} = ${num(p.b)}`,
        regra: 'potencia',
        explicacao: 'Regra da potência: (tⁿ)\' = n·tⁿ⁻¹, com n = 1.',
      },
      {
        latex: `r'(t) = ${num(p.b)}`,
        explicacao: `A cada segundo, a taxa ${p.b >= 0 ? 'aumenta' : 'diminui'} ${num(Math.abs(p.b))} req/s.`,
      },
    ],
  }),
  calcularPrimitiva: (p) => ({
    resultado: `${afim.latexPrimitiva(p)} + C`,
    regras: ['soma', 'constante', 'potencia'],
    passos: [
      {
        latex: `\\int \\left(${afim.latexTaxa(p)}\\right)dt = \\int ${num(p.a)}\\,dt + \\int ${num(p.b)}t\\,dt`,
        regra: 'soma',
        explicacao: 'A integral da soma é a soma das integrais.',
      },
      {
        latex: `\\int ${num(p.a)}\\,dt = ${somaTermos([{ coef: p.a, corpo: 't' }])}`,
        regra: 'constante',
        explicacao: 'A integral de uma constante k é k·t.',
      },
      {
        latex: `\\int ${num(p.b)}t\\,dt = ${parenteses(p.b)}\\cdot\\frac{t^{2}}{2} = ${somaTermos([{ coef: p.b / 2, corpo: 't^{2}' }])}`,
        regra: 'potencia',
        explicacao: 'Regra da potência: ∫tⁿ dt = tⁿ⁺¹/(n+1), com n = 1.',
      },
      { latex: `R(t) = ${afim.latexPrimitiva(p)} + C`, explicacao: 'Primitiva geral.' },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 3. Quadrática: r(t) = a + bt + ct²
// ---------------------------------------------------------------------------
const quadratica: DefinicaoPerfil = {
  tipo: 'quadratica',
  nome: 'Crescimento acelerado',
  descricao: 'Faz a taxa crescer cada vez mais rápido.',
  funcao: 'Função quadrática (2º grau)',
  formaGeral: 'r(t) = a + bt + ct^{2}',
  derivadaGeral: 'b + 2ct',
  primitivaGeral: 'at + \\frac{b}{2}t^{2} + \\frac{c}{3}t^{3}',
  regrasDerivada: ['soma', 'constante', 'potencia'],
  regrasIntegral: ['soma', 'constante', 'potencia'],
  duracaoPadrao: 10,
  parametros: [
    { chave: 'a', simbolo: 'a', rotulo: 'Taxa inicial', unidade: 'req/s', padrao: 5, passo: 1, descricao: 'Taxa no instante t = 0.' },
    { chave: 'b', simbolo: 'b', rotulo: 'Termo linear', unidade: 'req/s²', padrao: 0, passo: 0.5, descricao: 'Coeficiente de t.' },
    { chave: 'c', simbolo: 'c', rotulo: 'Termo quadrático', unidade: 'req/s³', padrao: 0.2, passo: 0.05, descricao: 'Coeficiente de t².' },
  ],
  classificar: (p) =>
    p.c === 0
      ? 'Com c = 0 a função se reduz a uma afim (grau 1)'
      : `Função quadrática (grau 2), concavidade voltada para ${p.c > 0 ? 'cima' : 'baixo'}`,
  validar: (p) => exigirFinitos(p, ['a', 'b', 'c']),
  taxa: (p, t) => p.a + p.b * t + p.c * t * t,
  derivada: (p, t) => p.b + 2 * p.c * t,
  primitiva: (p, t) => p.a * t + (p.b * t * t) / 2 + (p.c * t ** 3) / 3,
  pontosCriticos: (p, T) => {
    if (p.c === 0) return [];
    const v = -p.b / (2 * p.c);
    return v > 0 && v < T ? [v] : [];
  },
  latexTaxa: (p) =>
    somaTermos([{ coef: p.a, corpo: '' }, { coef: p.b, corpo: 't' }, { coef: p.c, corpo: 't^{2}' }]),
  latexPrimitiva: (p) =>
    somaTermos([
      { coef: p.a, corpo: 't' },
      { coef: p.b / 2, corpo: 't^{2}' },
      { coef: p.c / 3, corpo: 't^{3}' },
    ]),
  calcularDerivada: (p) => {
    const resultado = somaTermos([{ coef: p.b, corpo: '' }, { coef: 2 * p.c, corpo: 't' }]);
    return {
      resultado,
      regras: ['soma', 'constante', 'potencia'],
      passos: [
        {
          latex: `r'(t) = \\frac{d}{dt}\\left(${num(p.a)}\\right) + \\frac{d}{dt}\\left(${num(p.b)}t\\right) + \\frac{d}{dt}\\left(${num(p.c)}t^{2}\\right)`,
          regra: 'soma',
          explicacao: 'A derivada da soma é a soma das derivadas de cada termo.',
        },
        { latex: `\\frac{d}{dt}\\left(${num(p.a)}\\right) = 0`, regra: 'constante', explicacao: 'O termo constante tem derivada zero.' },
        {
          latex: `\\frac{d}{dt}\\left(${num(p.b)}t\\right) = ${num(p.b)}, \\quad \\frac{d}{dt}\\left(${num(p.c)}t^{2}\\right) = ${parenteses(p.c)}\\cdot 2t = ${somaTermos([{ coef: 2 * p.c, corpo: 't' }])}`,
          regra: 'potencia',
          explicacao: 'Regra da potência: (tⁿ)\' = n·tⁿ⁻¹, com n = 1 e n = 2.',
        },
        {
          latex: `r'(t) = ${resultado}`,
          explicacao: 'A variação da taxa também cresce com o tempo: a carga acelera.',
        },
      ],
    };
  },
  calcularPrimitiva: (p) => ({
    resultado: `${quadratica.latexPrimitiva(p)} + C`,
    regras: ['soma', 'constante', 'potencia'],
    passos: [
      {
        latex: `\\int \\left(${quadratica.latexTaxa(p)}\\right)dt = \\int ${num(p.a)}\\,dt + \\int ${num(p.b)}t\\,dt + \\int ${num(p.c)}t^{2}\\,dt`,
        regra: 'soma',
        explicacao: 'A integral da soma é a soma das integrais.',
      },
      { latex: `\\int ${num(p.a)}\\,dt = ${somaTermos([{ coef: p.a, corpo: 't' }])}`, regra: 'constante', explicacao: 'Integral de uma constante.' },
      {
        latex: `\\int ${num(p.b)}t\\,dt = ${somaTermos([{ coef: p.b / 2, corpo: 't^{2}' }])}, \\quad \\int ${num(p.c)}t^{2}\\,dt = ${parenteses(p.c)}\\cdot\\frac{t^{3}}{3} = ${somaTermos([{ coef: p.c / 3, corpo: 't^{3}' }])}`,
        regra: 'potencia',
        explicacao: 'Regra da potência: ∫tⁿ dt = tⁿ⁺¹/(n+1).',
      },
      { latex: `R(t) = ${quadratica.latexPrimitiva(p)} + C`, explicacao: 'Primitiva geral.' },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 4. Exponencial: r(t) = a·e^{kt}
// ---------------------------------------------------------------------------
const exponencial: DefinicaoPerfil = {
  tipo: 'exponencial',
  nome: 'Crescimento exponencial',
  descricao: 'A taxa cresce proporcionalmente ao seu próprio valor.',
  funcao: 'Função exponencial',
  formaGeral: 'r(t) = a\\,e^{kt}',
  derivadaGeral: 'ak\\,e^{kt}',
  primitivaGeral: '\\frac{a}{k}\\,e^{kt}',
  regrasDerivada: ['cadeia'],
  regrasIntegral: ['exponencial'],
  duracaoPadrao: 10,
  parametros: [
    { chave: 'a', simbolo: 'a', rotulo: 'Taxa inicial', unidade: 'req/s', padrao: 5, passo: 1, descricao: 'Taxa no instante t = 0.' },
    { chave: 'k', simbolo: 'k', rotulo: 'Constante de crescimento', unidade: '1/s', padrao: 0.1, passo: 0.05, descricao: 'k > 0 cresce; k < 0 decai.' },
  ],
  classificar: (p) =>
    p.k > 0
      ? `Função exponencial crescente (dobra a cada ${numTexto(Math.LN2 / p.k, 2)} s)`
      : 'Função exponencial decrescente (decaimento)',
  validar: (p) => {
    const erros = exigirFinitos(p, ['a', 'k']);
    if (erros.length === 0 && p.k === 0) erros.push('A constante k deve ser diferente de zero (use o perfil constante).');
    return erros;
  },
  taxa: (p, t) => p.a * Math.exp(p.k * t),
  derivada: (p, t) => p.a * p.k * Math.exp(p.k * t),
  primitiva: (p, t) => (p.a / p.k) * Math.exp(p.k * t),
  pontosCriticos: () => [],
  latexTaxa: (p) => somaTermos([{ coef: p.a, corpo: `e^{${kt(p.k)}}` }]),
  latexPrimitiva: (p) => somaTermos([{ coef: p.a / p.k, corpo: `e^{${kt(p.k)}}` }]),
  calcularDerivada: (p) => {
    const e = `e^{${kt(p.k)}}`;
    const resultado = somaTermos([{ coef: p.a * p.k, corpo: e }]);
    return {
      resultado,
      regras: ['cadeia'],
      passos: [
        {
          latex: `u = ${kt(p.k)} \\;\\Rightarrow\\; \\frac{du}{dt} = ${num(p.k)}`,
          explicacao: 'Identificamos a função interna u(t) = kt.',
        },
        {
          latex: `\\frac{d}{dt}\\left(e^{u}\\right) = e^{u}\\cdot\\frac{du}{dt}`,
          regra: 'cadeia',
          explicacao: 'Regra da cadeia: deriva-se a externa (eᵘ) e multiplica-se pela derivada da interna.',
        },
        {
          latex: `r'(t) = ${num(p.a)}\\cdot ${e}\\cdot ${parenteses(p.k)} = ${resultado}`,
          explicacao: 'A constante multiplicativa a é mantida. A variação é proporcional à própria taxa: r\'(t) = k·r(t).',
        },
      ],
    };
  },
  calcularPrimitiva: (p) => {
    const e = `e^{${kt(p.k)}}`;
    return {
      resultado: `${exponencial.latexPrimitiva(p)} + C`,
      regras: ['exponencial'],
      passos: [
        {
          latex: `\\int e^{kt}\\,dt = \\frac{1}{k}e^{kt} + C`,
          regra: 'exponencial',
          explicacao: 'Regra da exponencial (com a substituição u = kt, du = k·dt).',
        },
        {
          latex: `\\int ${num(p.a)}${e}\\,dt = ${num(p.a)}\\cdot\\frac{1}{${num(p.k)}}${e} + C = ${exponencial.latexPrimitiva(p)} + C`,
          explicacao: 'Aplicando com a e k do perfil.',
        },
      ],
    };
  },
};

// ---------------------------------------------------------------------------
// 5. Trigonométrica: r(t) = a + b·sen(ωt)
// ---------------------------------------------------------------------------
const trigonometrica: DefinicaoPerfil = {
  tipo: 'trigonometrica',
  nome: 'Carga oscilante',
  descricao: 'Alterna períodos de maior e menor carga.',
  funcao: 'Função trigonométrica (seno)',
  formaGeral: `r(t) = a + b\\,${SEN}(\\omega t)`,
  derivadaGeral: 'b\\omega\\cos(\\omega t)',
  primitivaGeral: 'at - \\frac{b}{\\omega}\\cos(\\omega t)',
  regrasDerivada: ['soma', 'constante', 'cadeia'],
  regrasIntegral: ['soma', 'constante', 'trigonometrica'],
  duracaoPadrao: 20,
  parametros: [
    { chave: 'a', simbolo: 'a', rotulo: 'Taxa média', unidade: 'req/s', padrao: 10, passo: 1, descricao: 'Valor em torno do qual a taxa oscila.' },
    { chave: 'b', simbolo: 'b', rotulo: 'Amplitude', unidade: 'req/s', padrao: 5, passo: 1, descricao: 'Afastamento máximo da média.' },
    { chave: 'w', simbolo: 'ω', rotulo: 'Frequência angular', unidade: 'rad/s', padrao: 1, passo: 0.1, descricao: 'Período = 2π/ω.' },
  ],
  classificar: (p) =>
    `Função trigonométrica senoidal, período 2π/ω ≈ ${numTexto((2 * Math.PI) / p.w, 2)} s`,
  validar: (p) => {
    const erros = exigirFinitos(p, ['a', 'b', 'w']);
    if (erros.length === 0 && p.w <= 0) erros.push('A frequência ω deve ser positiva.');
    return erros;
  },
  taxa: (p, t) => p.a + p.b * Math.sin(p.w * t),
  derivada: (p, t) => p.b * p.w * Math.cos(p.w * t),
  primitiva: (p, t) => p.a * t - (p.b / p.w) * Math.cos(p.w * t),
  pontosCriticos: (p, T) => {
    const pontos: number[] = [];
    if (p.b === 0) return pontos;
    // cos(ωt) = 0  ⇔  ωt = π/2 + nπ
    for (let n = 0; ; n++) {
      const t = (Math.PI / 2 + n * Math.PI) / p.w;
      if (t >= T) break;
      if (t > 0) pontos.push(t);
    }
    return pontos;
  },
  latexTaxa: (p) =>
    somaTermos([{ coef: p.a, corpo: '' }, { coef: p.b, corpo: `\\,${SEN}(${kt(p.w)})` }]).replace(/^\\,/, ''),
  latexPrimitiva: (p) =>
    somaTermos([{ coef: p.a, corpo: 't' }, { coef: -p.b / p.w, corpo: `\\cos(${kt(p.w)})` }]),
  calcularDerivada: (p) => {
    const arg = kt(p.w);
    const resultado = somaTermos([{ coef: p.b * p.w, corpo: `\\cos(${arg})` }]);
    return {
      resultado,
      regras: ['soma', 'constante', 'cadeia'],
      passos: [
        {
          latex: `r'(t) = \\frac{d}{dt}\\left(${num(p.a)}\\right) + \\frac{d}{dt}\\left(${num(p.b)}\\,${SEN}(${arg})\\right)`,
          regra: 'soma',
          explicacao: 'A derivada da soma é a soma das derivadas.',
        },
        { latex: `\\frac{d}{dt}\\left(${num(p.a)}\\right) = 0`, regra: 'constante', explicacao: 'O termo constante tem derivada zero.' },
        {
          latex: `u = ${arg} \\;\\Rightarrow\\; \\frac{du}{dt} = ${num(p.w)}, \\quad \\frac{d}{dt}${SEN}(u) = \\cos(u)\\cdot\\frac{du}{dt}`,
          regra: 'cadeia',
          explicacao: 'Regra da cadeia com a função interna u = ωt.',
        },
        {
          latex: `r'(t) = ${num(p.b)}\\cdot\\cos(${arg})\\cdot ${num(p.w)} = ${resultado}`,
          explicacao: 'O sinal de r\'(t) indica se a carga está subindo ou descendo naquele instante.',
        },
      ],
    };
  },
  calcularPrimitiva: (p) => {
    const arg = kt(p.w);
    return {
      resultado: `${trigonometrica.latexPrimitiva(p)} + C`,
      regras: ['soma', 'constante', 'trigonometrica'],
      passos: [
        {
          latex: `\\int \\left(${trigonometrica.latexTaxa(p)}\\right)dt = \\int ${num(p.a)}\\,dt + ${num(p.b)}\\int ${SEN}(${arg})\\,dt`,
          regra: 'soma',
          explicacao: 'A integral da soma é a soma das integrais.',
        },
        { latex: `\\int ${num(p.a)}\\,dt = ${somaTermos([{ coef: p.a, corpo: 't' }])}`, regra: 'constante', explicacao: 'Integral de uma constante.' },
        {
          latex: `\\int ${SEN}(\\omega t)\\,dt = -\\frac{1}{\\omega}\\cos(\\omega t) \\;\\Rightarrow\\; ${num(p.b)}\\int ${SEN}(${arg})\\,dt = ${somaTermos([{ coef: -p.b / p.w, corpo: `\\cos(${arg})` }])}`,
          regra: 'trigonometrica',
          explicacao: 'Regra trigonométrica: a primitiva do seno é o menos cosseno (dividido por ω).',
        },
        { latex: `R(t) = ${trigonometrica.latexPrimitiva(p)} + C`, explicacao: 'Primitiva geral.' },
      ],
    };
  },
};

// ---------------------------------------------------------------------------
// 6. Composto (pico): r(t) = a + b·t·e^{-kt}
// ---------------------------------------------------------------------------
const composto: DefinicaoPerfil = {
  tipo: 'composto',
  nome: 'Pico de acessos',
  descricao: 'Sobe até um pico e retorna gradualmente à taxa inicial.',
  funcao: 'Produto de funções (afim × exponencial)',
  formaGeral: 'r(t) = a + b\\,t\\,e^{-kt}',
  derivadaGeral: 'b\\,e^{-kt}(1 - kt)',
  primitivaGeral: 'at - \\frac{b}{k^{2}}(kt + 1)\\,e^{-kt}',
  regrasDerivada: ['soma', 'constante', 'produto', 'potencia', 'cadeia'],
  regrasIntegral: ['soma', 'constante', 'partes', 'exponencial'],
  duracaoPadrao: 10,
  parametros: [
    { chave: 'a', simbolo: 'a', rotulo: 'Taxa de base', unidade: 'req/s', padrao: 5, passo: 1, descricao: 'Taxa antes e depois do pico.' },
    { chave: 'b', simbolo: 'b', rotulo: 'Intensidade do pico', unidade: 'req/s²', padrao: 50, passo: 5, descricao: 'Altura do pico ≈ a + b/(k·e).' },
    { chave: 'k', simbolo: 'k', rotulo: 'Constante de decaimento', unidade: '1/s', padrao: 1, passo: 0.1, descricao: 'O pico ocorre em t = 1/k.' },
  ],
  classificar: (p) =>
    `Produto de uma função afim por uma exponencial; pico em t = 1/k = ${numTexto(1 / p.k, 2)} s`,
  validar: (p) => {
    const erros = exigirFinitos(p, ['a', 'b', 'k']);
    if (erros.length === 0 && p.k <= 0) erros.push('A constante k deve ser positiva para que a carga retorne à base.');
    return erros;
  },
  taxa: (p, t) => p.a + p.b * t * Math.exp(-p.k * t),
  derivada: (p, t) => p.b * Math.exp(-p.k * t) * (1 - p.k * t),
  primitiva: (p, t) => p.a * t - (p.b / (p.k * p.k)) * (p.k * t + 1) * Math.exp(-p.k * t),
  pontosCriticos: (p, T) => {
    const t = 1 / p.k;
    return p.b !== 0 && t > 0 && t < T ? [t] : [];
  },
  latexTaxa: (p) => somaTermos([{ coef: p.a, corpo: '' }, { coef: p.b, corpo: `t\\,e^{${kt(-p.k)}}` }]),
  latexPrimitiva: (p) =>
    somaTermos([
      { coef: p.a, corpo: 't' },
      { coef: -p.b / (p.k * p.k), corpo: `\\left(${somaTermos([{ coef: p.k, corpo: 't' }, { coef: 1, corpo: '' }])}\\right)e^{${kt(-p.k)}}` },
    ]),
  calcularDerivada: (p) => {
    const e = `e^{${kt(-p.k)}}`;
    const umMenosKt = somaTermos([{ coef: 1, corpo: '' }, { coef: -p.k, corpo: 't' }]);
    const resultado = somaTermos([{ coef: p.b, corpo: `${e}\\left(${umMenosKt}\\right)` }]);
    return {
      resultado,
      regras: ['soma', 'constante', 'produto', 'potencia', 'cadeia'],
      passos: [
        {
          latex: `r'(t) = \\frac{d}{dt}\\left(${num(p.a)}\\right) + ${num(p.b)}\\cdot\\frac{d}{dt}\\left(t\\,${e}\\right)`,
          regra: 'soma',
          explicacao: 'A derivada da soma é a soma das derivadas; a constante b é mantida.',
        },
        { latex: `\\frac{d}{dt}\\left(${num(p.a)}\\right) = 0`, regra: 'constante', explicacao: 'O termo constante tem derivada zero.' },
        {
          latex: `\\frac{d}{dt}\\left(t\\,${e}\\right) = (t)'\\,${e} + t\\,\\left(${e}\\right)'`,
          regra: 'produto',
          explicacao: 'Regra do produto: (f·g)\' = f\'·g + f·g\', com f = t e g = e^(−kt).',
        },
        { latex: `(t)' = 1`, regra: 'potencia', explicacao: 'Regra da potência com n = 1.' },
        {
          latex: `\\left(${e}\\right)' = ${e}\\cdot ${parenteses(-p.k)} = ${somaTermos([{ coef: -p.k, corpo: e }])}`,
          regra: 'cadeia',
          explicacao: 'Regra da cadeia com u = −kt, du/dt = −k.',
        },
        {
          latex: `\\frac{d}{dt}\\left(t\\,${e}\\right) = ${e} ${p.k >= 0 ? '-' : '+'} ${num(Math.abs(p.k)) === '1' ? '' : num(Math.abs(p.k))}t\\,${e} = ${e}\\left(${umMenosKt}\\right)`,
          explicacao: 'Colocando e^(−kt) em evidência.',
        },
        {
          latex: `r'(t) = ${resultado}`,
          explicacao: `r'(t) > 0 antes de t = 1/k (subida), r'(t) = 0 no pico e r'(t) < 0 depois (descida).`,
        },
      ],
    };
  },
  calcularPrimitiva: (p) => {
    const e = `e^{${kt(-p.k)}}`;
    const inv = num(1 / p.k);
    return {
      resultado: `${composto.latexPrimitiva(p)} + C`,
      regras: ['soma', 'constante', 'partes', 'exponencial'],
      passos: [
        {
          latex: `\\int \\left(${composto.latexTaxa(p)}\\right)dt = \\int ${num(p.a)}\\,dt + ${num(p.b)}\\int t\\,${e}\\,dt`,
          regra: 'soma',
          explicacao: 'A integral da soma é a soma das integrais.',
        },
        { latex: `\\int ${num(p.a)}\\,dt = ${somaTermos([{ coef: p.a, corpo: 't' }])}`, regra: 'constante', explicacao: 'Integral de uma constante.' },
        {
          latex: `u = t,\\; dv = ${e}\\,dt \\;\\Rightarrow\\; du = dt,\\; v = -${inv === '1' ? '' : inv}${e}`,
          regra: 'partes',
          explicacao: 'Integração por partes: escolhemos u = t (fica mais simples ao derivar).',
        },
        {
          latex: `\\int u\\,dv = uv - \\int v\\,du = -${inv === '1' ? '' : inv}t\\,${e} + ${inv === '1' ? '' : inv}\\int ${e}\\,dt`,
          regra: 'partes',
          explicacao: '∫u dv = u·v − ∫v du.',
        },
        {
          latex: `\\int t\\,${e}\\,dt = -\\frac{${e}\\left(${somaTermos([{ coef: p.k, corpo: 't' }, { coef: 1, corpo: '' }])}\\right)}{${num(p.k * p.k)}}`,
          regra: 'exponencial',
          explicacao: 'A integral restante é exponencial: ∫e^(−kt) dt = −e^(−kt)/k.',
        },
        { latex: `R(t) = ${composto.latexPrimitiva(p)} + C`, explicacao: 'Primitiva geral.' },
      ],
    };
  },
};

export const PERFIS: Record<TipoPerfil, DefinicaoPerfil> = {
  constante,
  afim,
  quadratica,
  exponencial,
  trigonometrica,
  composto,
};

export const LISTA_PERFIS: DefinicaoPerfil[] = Object.values(PERFIS);

export function obterPerfil(tipo: TipoPerfil): DefinicaoPerfil {
  const perfil = PERFIS[tipo];
  if (!perfil) throw new Error(`Perfil desconhecido: ${tipo}`);
  return perfil;
}

export function parametrosPadrao(tipo: TipoPerfil): Parametros {
  return Object.fromEntries(obterPerfil(tipo).parametros.map((d) => [d.chave, d.padrao]));
}

export const ROTULOS_REGRAS_DERIVADA = {
  constante: 'Regra da constante',
  potencia: 'Regra da potência',
  soma: 'Regra da soma/subtração',
  produto: 'Regra do produto',
  cadeia: 'Regra da cadeia',
} as const;

export const ROTULOS_REGRAS_INTEGRAL = {
  constante: 'Regra da constante',
  potencia: 'Regra da potência',
  soma: 'Regra da soma/subtração',
  exponencial: 'Regra da exponencial',
  trigonometrica: 'Regra trigonométrica',
  partes: 'Integração por partes',
} as const;
