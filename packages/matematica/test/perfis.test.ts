import { describe, expect, it } from 'vitest';
import { analisarCenario, LISTA_PERFIS, obterPerfil, parametrosPadrao, type TipoPerfil } from '../src';

const umaEtapa = (perfil: TipoPerfil, parametros: Record<string, number>, duracao: number) =>
  analisarCenario({ etapas: [{ perfil, parametros, duracao }] });

describe('perfil afim — exemplo do enunciado r(t) = 5 + 2t', () => {
  const r = umaEtapa('afim', { a: 5, b: 2 }, 10);
  const e = r.analise!.etapas[0];

  it('é válido e prevê 150 requisições', () => {
    expect(r.valido).toBe(true);
    expect(r.analise!.totalPrevisto).toBeCloseTo(150, 10);
    expect(r.analise!.totalProgramado).toBe(150);
  });

  it('reproduz a tabela: início, após 5 s e após 10 s', () => {
    const linha = (t: number) => r.analise!.tabela.find((l) => l.t === t)!;
    expect(linha(0)).toMatchObject({ taxa: 5, acumulado: 0 });
    expect(linha(5).taxa).toBeCloseTo(15);
    expect(linha(5).acumulado).toBeCloseTo(50);
    expect(linha(10).taxa).toBeCloseTo(25);
    expect(linha(10).acumulado).toBeCloseTo(150);
  });

  it('deriva r\'(t) = 2 pelas regras da soma, constante e potência', () => {
    expect(e.derivada.resultado).toBe('2');
    expect(e.derivada.regras).toEqual(['soma', 'constante', 'potencia']);
  });

  it('integra para R(t) = 5t + t² + C', () => {
    expect(e.latexTaxa).toBe('5 + 2t');
    expect(e.primitiva.resultado).toBe('5t + t^{2} + C');
  });

  it('tem domínio [0, 10] e imagem [5, 25]', () => {
    expect(e.dominio).toEqual({ inicio: 0, fim: 10 });
    expect(e.imagem.min).toBe(5);
    expect(e.imagem.max).toBe(25);
  });
});

describe('integrais definidas de cada perfil', () => {
  const casos: [TipoPerfil, Record<string, number>, number, number][] = [
    ['constante', { c: 10 }, 10, 100],
    ['quadratica', { a: 5, b: 0, c: 0.2 }, 10, 50 + (0.2 * 1000) / 3],
    ['exponencial', { a: 5, k: 0.1 }, 10, 50 * (Math.E - 1)],
    ['trigonometrica', { a: 10, b: 5, w: 1 }, 10, 100 + 5 * (1 - Math.cos(10))],
    ['composto', { a: 5, b: 50, k: 1 }, 10, 50 + 50 * (1 - 11 * Math.exp(-10))],
  ];

  it.each(casos)('%s', (perfil, p, T, esperado) => {
    const r = umaEtapa(perfil, p, T);
    expect(r.valido).toBe(true);
    expect(r.analise!.totalPrevisto).toBeCloseTo(esperado, 9);
    expect(r.analise!.totalProgramado).toBe(Math.floor(esperado));
  });

  it('a primitiva confere com a regra de Simpson e a derivada com a diferença central', () => {
    for (const perfil of ['constante', 'afim', 'quadratica', 'exponencial', 'trigonometrica', 'composto'] as const) {
      const def = obterPerfil(perfil);
      const r = umaEtapa(perfil, parametrosPadrao(perfil), def.duracaoPadrao);
      const v = r.analise!.etapas[0].verificacao;
      expect(v.diferencaIntegral, perfil).toBeLessThan(1e-6);
      expect(v.diferencaDerivada, perfil).toBeLessThan(1e-4);
    }
  });

  it('cada perfil diz qual função estudada ele é e quais regras usa', () => {
    const funcoes = LISTA_PERFIS.map((p) => [p.tipo, p.funcao]);
    expect(funcoes).toEqual([
      ['constante', 'Função constante'],
      ['afim', 'Função afim (1º grau)'],
      ['quadratica', 'Função quadrática (2º grau)'],
      ['exponencial', 'Função exponencial'],
      ['trigonometrica', 'Função trigonométrica (seno)'],
      ['composto', 'Produto de funções (afim × exponencial)'],
    ]);
    for (const p of LISTA_PERFIS) {
      const par = parametrosPadrao(p.tipo);
      // As regras declaradas (usadas na aba Cálculos) são as que o passo a passo de fato aplica.
      expect([...p.regrasDerivada].sort(), p.tipo).toEqual([...p.calcularDerivada(par).regras].sort());
      expect([...p.regrasIntegral].sort(), p.tipo).toEqual([...p.calcularPrimitiva(par).regras].sort());
      expect(umaEtapa(p.tipo, par, p.duracaoPadrao).analise!.etapas[0].funcao).toBe(p.funcao);
    }
  });
});

describe('derivadas', () => {
  it('quadrática: r\'(t) = 0,4t', () => {
    const def = obterPerfil('quadratica');
    const p = { a: 5, b: 0, c: 0.2 };
    expect(def.calcularDerivada(p).resultado).toBe('0{,}4t');
    expect(def.derivada(p, 5)).toBeCloseTo(2);
  });

  it('exponencial usa a regra da cadeia: r\'(t) = 0,5e^{0,1t}', () => {
    const c = obterPerfil('exponencial').calcularDerivada({ a: 5, k: 0.1 });
    expect(c.resultado).toBe('0{,}5e^{0{,}1t}');
    expect(c.regras).toContain('cadeia');
  });

  it('trigonométrica: r\'(t) = 5cos(t)', () => {
    const c = obterPerfil('trigonometrica').calcularDerivada({ a: 10, b: 5, w: 1 });
    expect(c.resultado).toBe('5\\cos(t)');
    expect(c.regras).toEqual(['soma', 'constante', 'cadeia']);
  });

  it('composto usa a regra do produto e tem o pico em t = 1/k', () => {
    const def = obterPerfil('composto');
    const p = { a: 5, b: 50, k: 1 };
    const c = def.calcularDerivada(p);
    expect(c.regras).toEqual(expect.arrayContaining(['produto', 'cadeia', 'soma', 'constante']));
    expect(def.derivada(p, 1)).toBeCloseTo(0, 12);
    const e = umaEtapa('composto', p, 10).analise!.etapas[0];
    expect(e.imagem.tMax).toBe(1);
    expect(e.imagem.max).toBeCloseTo(5 + 50 / Math.E, 10);
    expect(e.primitiva.regras).toContain('partes');
    expect(e.latexTaxa).toBe('5 + 50t\\,e^{-t}');
  });
});

describe('validação', () => {
  it('rejeita taxa negativa no intervalo', () => {
    const r = umaEtapa('afim', { a: 5, b: -2 }, 10);
    expect(r.valido).toBe(false);
    expect(r.erros[0]).toMatch(/negativa/);
    expect(r.analise!.etapas[0].imagem.min).toBe(-15);
  });

  it('encontra o mínimo interno da senoide', () => {
    const r = umaEtapa('trigonometrica', { a: 2, b: 5, w: 1 }, 10);
    expect(r.valido).toBe(false);
    expect(r.analise!.etapas[0].imagem.min).toBeCloseTo(-3, 10);
    expect(r.analise!.etapas[0].imagem.tMin).toBeCloseTo((3 * Math.PI) / 2, 10);
  });

  it('aceita senoide que não fica negativa', () => {
    expect(umaEtapa('trigonometrica', { a: 10, b: 5, w: 1 }, 10).valido).toBe(true);
  });

  it('rejeita parâmetros estruturalmente inválidos', () => {
    expect(umaEtapa('exponencial', { a: 5, k: 0 }, 10).erros[0]).toMatch(/diferente de zero/);
    expect(umaEtapa('composto', { a: 5, b: 50, k: -1 }, 10).erros[0]).toMatch(/positiva/);
    expect(umaEtapa('constante', { c: 10 }, 0).erros[0]).toMatch(/duração/);
  });

  it('respeita os limites de taxa, duração e quantidade', () => {
    expect(umaEtapa('constante', { c: 1000 }, 10).erros.join()).toMatch(/limite de 300 req\/s/);
    expect(umaEtapa('constante', { c: 10 }, 500).erros.join()).toMatch(/120 s/);
    const limites = { duracaoMaxima: 120, taxaMaxima: 300, requisicoesMaximas: 20, etapasMaximas: 2 };
    const r = analisarCenario({ etapas: [{ perfil: 'constante', parametros: { c: 10 }, duracao: 5 }] }, limites);
    expect(r.erros.join()).toMatch(/limite é 20/);
  });
});
