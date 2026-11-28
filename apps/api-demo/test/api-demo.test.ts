import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { criarApiDemo, USUARIO_DEMO, type ApiDemo, type ConfigDemo, type EstadoDemo } from '../src/app';

let api: ApiDemo | undefined;

async function iniciar(config: Partial<ConfigDemo> = {}) {
  api = criarApiDemo(config);
  await new Promise<void>((r) => api!.servidor.listen(0, '127.0.0.1', () => r()));
  const { port } = api.servidor.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  await api?.fechar();
  api = undefined;
});

describe('API de demonstração', () => {
  it('responde rápido em /produtos', async () => {
    const base = await iniciar();
    const inicio = performance.now();
    const res = await fetch(`${base}/produtos`);
    expect(res.status).toBe(200);
    expect(await res.json()).toHaveLength(8);
    expect(performance.now() - inicio).toBeLessThan(200);
  });

  it('aplica o atraso configurado em /produtos/lento', async () => {
    const base = await iniciar();
    const inicio = performance.now();
    const res = await fetch(`${base}/produtos/lento?atraso=250`);
    await res.arrayBuffer();
    expect(res.status).toBe(200);
    expect(performance.now() - inicio).toBeGreaterThanOrEqual(240);
  });

  it('enfileira e rejeita com 503 quando a fila está cheia', async () => {
    const base = await iniciar({ fila: { trabalhadores: 2, tempoProcessamentoMs: 150, capacidade: 3 } });
    // 2 processando + 3 aguardando = 5 aceitas; as outras 3 são rejeitadas.
    const respostas = await Promise.all(
      Array.from({ length: 8 }, () => fetch(`${base}/produtos/fila`).then(async (r) => {
        await r.arrayBuffer();
        return r;
      })),
    );
    const status = respostas.map((r) => r.status).sort();
    expect(status.filter((s) => s === 200)).toHaveLength(5);
    expect(status.filter((s) => s === 503)).toHaveLength(3);
    const esperas = respostas.filter((r) => r.status === 200).map((r) => Number(r.headers.get('x-espera-fila-ms')));
    expect(Math.max(...esperas)).toBeGreaterThanOrEqual(250);

    const estado = (await (await fetch(`${base}/estado`)).json()) as EstadoDemo;
    expect(estado.fila).toMatchObject({ atendidas: 5, rejeitadas: 3, maiorFila: 3, aguardando: 0, emProcessamento: 0 });
  });

  it('permite alterar a configuração da fila', async () => {
    const base = await iniciar();
    const res = await fetch(`${base}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trabalhadores: 8, capacidade: 50 }),
    });
    const estado = (await res.json()) as EstadoDemo;
    expect(estado.config.fila).toMatchObject({ trabalhadores: 8, capacidade: 50, tempoProcessamentoMs: 200 });
  });

  it('exige token em /produtos/protegido e o entrega em /login', async () => {
    const base = await iniciar();
    expect((await fetch(`${base}/produtos/protegido`)).status).toBe(401);

    const login = (corpo: unknown) =>
      fetch(`${base}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    expect((await login({ email: USUARIO_DEMO.email, password: 'errada' })).status).toBe(401);

    const res = await login({ email: USUARIO_DEMO.email, password: USUARIO_DEMO.senha });
    expect(res.status).toBe(200);
    const { accessToken, expiresAt } = (await res.json()) as { accessToken: string; expiresAt: string };
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());

    const comToken = await fetch(`${base}/produtos/protegido`, { headers: { Authorization: `Bearer ${accessToken}` } });
    expect(comToken.status).toBe(200);
    expect(await comToken.json()).toHaveLength(8);
    expect((await fetch(`${base}/produtos/protegido`, { headers: { Authorization: 'Bearer inventado' } })).status).toBe(401);

    const estado = (await (await fetch(`${base}/estado`)).json()) as EstadoDemo;
    expect(estado.protegidas).toEqual({ autorizadas: 1, negadas: 2, logins: 1 });
  });

  it('retorna 404 para rotas desconhecidas', async () => {
    const base = await iniciar();
    expect((await fetch(`${base}/nada`)).status).toBe(404);
  });
});
