import net, { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApiDemo, type ApiDemo } from '@cargalab/api-demo';
import type { CenarioConfig } from '@cargalab/matematica';
import { Executor, type OpcoesExecucao } from '../src/executor';
import { calcularResumo, calcularSerie, type Resumo } from '../src/resultados';

let api: ApiDemo;
let base: string;

beforeAll(async () => {
  api = criarApiDemo({ fila: { trabalhadores: 2, tempoProcessamentoMs: 300, capacidade: 2 } });
  await new Promise<void>((r) => api.servidor.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(api.servidor.address() as AddressInfo).port}`;
});

afterAll(() => api.fechar());

const constante = (c: number, duracao: number): CenarioConfig => ({
  etapas: [{ perfil: 'constante', parametros: { c }, duracao }],
});

async function executar(opcoes: Partial<OpcoesExecucao> & Pick<OpcoesExecucao, 'url' | 'cenario'>) {
  const ex = new Executor({ timeoutMs: 5000, maxConcorrentes: 100, toleranciaAtrasoMs: 500, ...opcoes });
  await ex.iniciar();
  return { ex, resumo: calcularResumo(ex.registros) };
}

function conferirContagens(r: Resumo) {
  expect(r.enviadas + r.naoEnviadas + r.naoIniciadas).toBe(r.programadas);
  expect(r.sucessos + r.falhasHttp + r.errosConexao + r.timeouts + r.canceladas).toBe(r.enviadas);
  expect(r.emAndamento).toBe(0);
}

describe('executor', () => {
  it('10 req/s durante 2 s: 20 tentativas programadas, enviadas e respondidas', async () => {
    const { ex, resumo } = await executar({ url: `${base}/produtos`, cenario: constante(10, 2) });
    expect(ex.estado).toBe('concluida');
    expect(resumo).toMatchObject({ programadas: 20, enviadas: 20, sucessos: 20, naoEnviadas: 0 });
    conferirContagens(resumo);
    // Os disparos seguem o relógio: o último sai perto de 1,9 s.
    const ultimo = ex.registros.at(-1)!;
    expect(ultimo.programadoMs).toBeCloseTo(1900, 6);
    expect(ultimo.enviadoMs!).toBeGreaterThanOrEqual(1900);
    expect(resumo.atrasoDisparoMaxMs!).toBeLessThan(100);
    expect(resumo.latenciaP95Ms).not.toBeNull();
    const serie = calcularSerie(ex.registros, ex.duracaoProgramadaMs);
    expect(serie.map((s) => s.programadas)).toEqual([10, 10]);
    expect(serie.map((s) => s.enviadas)).toEqual([10, 10]);
  });

  it('não espera as respostas anteriores para disparar (modelo aberto)', async () => {
    // Respostas de 800 ms, mas 10 disparos programados em 1 s.
    const { ex, resumo } = await executar({ url: `${base}/produtos/lento?atraso=800`, cenario: constante(10, 1) });
    expect(resumo.enviadas).toBe(10);
    expect(ex.registros[9].enviadoMs!).toBeLessThan(1000);
    expect(Math.max(...ex.picoEmAndamentoPorSegundo)).toBeGreaterThanOrEqual(8);
  });

  it('registra como não enviadas as que excedem o limite de simultâneas', async () => {
    const { resumo } = await executar({
      url: `${base}/produtos/lento?atraso=2500`,
      cenario: constante(20, 1),
      maxConcorrentes: 5,
    });
    expect(resumo).toMatchObject({ programadas: 20, enviadas: 5, naoEnviadas: 15, sucessos: 5 });
    expect(resumo.naoEnviadasPorMotivo.limite_concorrencia).toBe(15);
    conferirContagens(resumo);
  });

  it('classifica timeouts', async () => {
    const { resumo } = await executar({
      url: `${base}/produtos/lento?atraso=1500`,
      cenario: constante(5, 1),
      timeoutMs: 200,
    });
    expect(resumo).toMatchObject({ programadas: 5, timeouts: 5, sucessos: 0 });
    expect(resumo.latenciaMediaMs).toBeNull(); // só respostas HTTP entram na média
    conferirContagens(resumo);
  });

  it('classifica falhas HTTP (503 da fila cheia)', async () => {
    const { resumo } = await executar({ url: `${base}/produtos/fila`, cenario: constante(20, 1) });
    expect(resumo.falhasHttp).toBeGreaterThan(0);
    expect(resumo.porStatus['503']).toBe(resumo.falhasHttp);
    expect(resumo.sucessos + resumo.falhasHttp).toBe(20);
    conferirContagens(resumo);
  });

  it('classifica erros de conexão', async () => {
    // Uma porta livre e fechada: a conexão é recusada.
    const temp = net.createServer();
    await new Promise<void>((r) => temp.listen(0, '127.0.0.1', () => r()));
    const porta = (temp.address() as AddressInfo).port;
    await new Promise((r) => temp.close(r));
    const { resumo } = await executar({ url: `http://127.0.0.1:${porta}/`, cenario: constante(5, 1) });
    expect(resumo.errosConexao).toBe(5);
    expect(Object.keys(resumo.errosPorMotivo)).toContain('ECONNREFUSED');
    conferirContagens(resumo);
  });

  it('interrupção cancela as em andamento e não inicia as restantes', async () => {
    const ex = new Executor({
      url: `${base}/produtos/lento?atraso=3000`,
      cenario: constante(10, 5),
      timeoutMs: 5000,
      maxConcorrentes: 100,
      toleranciaAtrasoMs: 500,
    });
    const fim = ex.iniciar();
    await new Promise((r) => setTimeout(r, 1050));
    ex.interromper();
    await fim;
    const resumo = calcularResumo(ex.registros);
    expect(ex.estado).toBe('interrompida');
    expect(resumo.programadas).toBe(50);
    expect(resumo.enviadas).toBeGreaterThanOrEqual(10);
    expect(resumo.enviadas).toBeLessThanOrEqual(12);
    expect(resumo.canceladas).toBe(resumo.enviadas);
    expect(resumo.naoIniciadas).toBe(50 - resumo.enviadas);
    conferirContagens(resumo);
  });
});
