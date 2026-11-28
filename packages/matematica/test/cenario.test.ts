import { describe, expect, it } from 'vitest';
import { analisarCenario, criarFuncaoCarga, gerarAgenda, media, percentil, programadasPorSegundo } from '../src';
import type { CenarioConfig } from '../src';

describe('limites na transição entre etapas', () => {
  it('transição contínua: rampa até 25 req/s seguida de 25 req/s', () => {
    const r = analisarCenario({
      etapas: [
        { perfil: 'afim', parametros: { a: 5, b: 2 }, duracao: 10 },
        { perfil: 'constante', parametros: { c: 25 }, duracao: 5 },
      ],
    });
    const tr = r.analise!.transicao!;
    expect(tr.instante).toBe(10);
    expect(tr.limiteEsquerda).toBeCloseTo(25);
    expect(tr.limiteDireita).toBe(25);
    expect(tr.limiteExiste).toBe(true);
    expect(tr.continua).toBe(true);
    expect(r.analise!.totalPrevisto).toBeCloseTo(150 + 125);
  });

  it('mudança brusca: 10 req/s para 40 req/s, o limite bilateral não existe', () => {
    const r = analisarCenario({
      etapas: [
        { perfil: 'constante', parametros: { c: 10 }, duracao: 5 },
        { perfil: 'constante', parametros: { c: 40 }, duracao: 5 },
      ],
    });
    const tr = r.analise!.transicao!;
    expect(r.valido).toBe(true);
    expect(tr.limiteExiste).toBe(false);
    expect(tr.salto).toBe(30);
    expect(tr.aproximacoes.map((a) => [a.esquerda, a.direita])).toEqual([
      [10, 40], [10, 40], [10, 40], [10, 40],
    ]);
    expect(tr.passos.at(-2)!.latex).toContain('\\nexists');
  });

  it('as aproximações laterais convergem para os limites', () => {
    const r = analisarCenario({
      etapas: [
        { perfil: 'afim', parametros: { a: 5, b: 2 }, duracao: 10 },
        { perfil: 'afim', parametros: { a: 25, b: -1 }, duracao: 10 },
      ],
    });
    const ap = r.analise!.transicao!.aproximacoes;
    expect(ap.map((a) => a.esquerda)).toEqual([23, 24.8, 24.98, 24.998].map((v) => expect.closeTo(v, 9)));
    expect(ap.at(-1)!.direita).toBeCloseTo(24.999, 9);
  });

  it('a função global usa o tempo local da segunda etapa', () => {
    const f = criarFuncaoCarga({
      etapas: [
        { perfil: 'constante', parametros: { c: 10 }, duracao: 5 },
        { perfil: 'afim', parametros: { a: 40, b: 1 }, duracao: 5 },
      ],
    });
    expect(f.taxa(4.999)).toBe(10);
    expect(f.taxa(5)).toBe(40);
    expect(f.taxa(7)).toBe(42);
    expect(f.acumulado(5)).toBe(50);
    expect(f.acumulado(7)).toBe(50 + 80 + 2);
  });
});

describe('agendamento por taxa de chegada', () => {
  it('10 req/s durante 10 s programa exatamente 100 tentativas espaçadas de 0,1 s', () => {
    const agenda = gerarAgenda({ etapas: [{ perfil: 'constante', parametros: { c: 10 }, duracao: 10 }] });
    expect(agenda.instantes).toHaveLength(100);
    agenda.instantes.forEach((t, j) => expect(t).toBeCloseTo(j / 10, 7));
    expect(programadasPorSegundo(agenda)).toEqual(new Array(10).fill(10));
  });

  it('a rampa 5 + 2t programa 150 disparos com N(t_j) = j', () => {
    const cenario: CenarioConfig = { etapas: [{ perfil: 'afim', parametros: { a: 5, b: 2 }, duracao: 10 }] };
    const agenda = gerarAgenda(cenario);
    const f = criarFuncaoCarga(cenario);
    expect(agenda.instantes).toHaveLength(150);
    agenda.instantes.forEach((t, j) => expect(f.acumulado(t)).toBeCloseTo(j, 6));
    for (let j = 1; j < agenda.instantes.length; j++) {
      expect(agenda.instantes[j]).toBeGreaterThan(agenda.instantes[j - 1]);
    }
    // 1º segundo: N(1) = 6, logo disparos j = 0..5.
    const porSegundo = programadasPorSegundo(agenda);
    expect(porSegundo[0]).toBe(6);
    expect(porSegundo.reduce((a, b) => a + b, 0)).toBe(150);
  });

  it('marca a etapa de cada disparo', () => {
    const agenda = gerarAgenda({
      etapas: [
        { perfil: 'constante', parametros: { c: 10 }, duracao: 2 },
        { perfil: 'constante', parametros: { c: 40 }, duracao: 1 },
      ],
    });
    expect(agenda.instantes).toHaveLength(60);
    expect(agenda.etapas.filter((e) => e === 0)).toHaveLength(20);
    expect(agenda.etapas.filter((e) => e === 1)).toHaveLength(40);
  });

  it('recusa cenários inválidos', () => {
    expect(() =>
      gerarAgenda({ etapas: [{ perfil: 'afim', parametros: { a: 5, b: -2 }, duracao: 10 }] }),
    ).toThrow(/negativa/);
  });
});

describe('estatística', () => {
  it('p95 pelo posto mais próximo', () => {
    expect(percentil(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBe(95);
    expect(percentil(Array.from({ length: 20 }, (_, i) => i + 1), 95)).toBe(19);
    expect(percentil([10, 20], 95)).toBe(20);
    expect(percentil([], 95)).toBeNull();
  });

  it('média', () => {
    expect(media([1, 2, 3, 6])).toBe(3);
    expect(media([])).toBeNull();
  });
});
