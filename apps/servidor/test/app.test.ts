import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApiDemo, type ApiDemo } from '@cargalab/api-demo';
import { abrirBanco, type Banco, type ExecucaoSalva } from '../src/banco';
import { criarApp } from '../src/app';

let demo: ApiDemo;
let banco: Banco;
let servidor: Server;
let base: string;

const ouvir = (s: Server) =>
  new Promise<string>((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

beforeAll(async () => {
  demo = criarApiDemo();
  const demoUrl = await ouvir(demo.servidor);
  banco = abrirBanco(':memory:');
  const { app } = criarApp({ banco, demoUrl, permitirExterno: false });
  servidor = createServer(app);
  base = await ouvir(servidor);
});

afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise((r) => servidor.close(r));
  await demo.fechar();
  banco.fechar();
});

const postar = (rota: string, corpo: unknown) =>
  fetch(`${base}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

async function aguardarFim(id: number): Promise<ExecucaoSalva> {
  for (;;) {
    const exec = (await (await fetch(`${base}/api/execucoes/${id}`)).json()) as ExecucaoSalva;
    if (exec.estado !== 'executando') return exec;
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe('servidor de controle', () => {
  it('lista os alvos da API de demonstração', async () => {
    const cfg = (await (await fetch(`${base}/api/config`)).json()) as { alvos: { id: string }[] };
    expect(cfg.alvos.slice(0, 4).map((a) => a.id)).toEqual(['rapida', 'lenta', 'fila', 'protegida']);
    expect(cfg.alvos.filter((a) => a.id.startsWith('playtcg-')).length).toBeGreaterThan(0);
  });

  it('executa, salva no histórico e exporta CSV', async () => {
    const cfg = (await (await fetch(`${base}/api/config`)).json()) as { alvos: { url: string }[] };
    const res = await postar('/api/execucoes', {
      nome: 'Rampa curta',
      url: cfg.alvos[0].url,
      cenario: { etapas: [{ perfil: 'afim', parametros: { a: 5, b: 2 }, duracao: 2 }] },
      opcoes: { timeoutMs: 2000, maxConcorrentes: 50 },
    });
    expect(res.status).toBe(201);
    const { id, programadas } = (await res.json()) as { id: number; programadas: number };
    expect(programadas).toBe(14); // ∫₀² (5 + 2t) dt = 10 + 4

    // Um teste por vez.
    const outro = await postar('/api/execucoes', {
      url: cfg.alvos[0].url,
      cenario: { etapas: [{ perfil: 'constante', parametros: { c: 1 }, duracao: 1 }] },
    });
    expect(outro.status).toBe(409);

    const exec = await aguardarFim(id);
    expect(exec.estado).toBe('concluida');
    expect(exec.nome).toBe('Rampa curta');
    expect(exec.resumo).toMatchObject({ programadas: 14, enviadas: 14, sucessos: 14 });
    expect(exec.serie!.map((s) => s.programadas)).toEqual([6, 8]);

    const historico = (await (await fetch(`${base}/api/execucoes`)).json()) as { id: number; perfis: string[] }[];
    expect(historico[0]).toMatchObject({ id, perfis: ['afim'] });

    const csv = await (await fetch(`${base}/api/execucoes/${id}/csv`)).text();
    const linhas = csv.trim().split('\r\n');
    expect(linhas[0]).toContain('indice,etapa,programado_ms');
    expect(linhas).toHaveLength(15);
    const csvSeg = await (await fetch(`${base}/api/execucoes/${id}/csv?tipo=segundos`)).text();
    expect(csvSeg.trim().split('\r\n')[1]).toMatch(/^0,6,6,6,/); // taxa média no 1º segundo = 6 req/s

    expect((await fetch(`${base}/api/execucoes/${id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(`${base}/api/execucoes/${id}`)).status).toBe(404);
  });

  it('interrompe pelo endpoint de parada', async () => {
    const cfg = (await (await fetch(`${base}/api/config`)).json()) as { alvos: { url: string }[] };
    const res = await postar('/api/execucoes', {
      url: cfg.alvos[1].url,
      cenario: { etapas: [{ perfil: 'constante', parametros: { c: 10 }, duracao: 10 }] },
    });
    const { id } = (await res.json()) as { id: number };
    await new Promise((r) => setTimeout(r, 500));
    expect((await postar(`/api/execucoes/${id}/parar`, {})).status).toBe(200);
    const exec = await aguardarFim(id);
    expect(exec.estado).toBe('interrompida');
    expect(exec.resumo!.naoIniciadas).toBeGreaterThan(80);
  });

  it('faz login antes do teste e envia o token em todas as requisições', async () => {
    const cfg = (await (await fetch(`${base}/api/config`)).json()) as {
      alvos: { id: string; url: string; login?: { url: string; campoUsuario: string; campoSenha: string; caminhoToken: string } }[];
    };
    const protegida = cfg.alvos.find((a) => a.id === 'protegida')!;
    const cenario = { etapas: [{ perfil: 'constante', parametros: { c: 10 }, duracao: 1 }] };
    const autenticacao = { ...protegida.login, usuario: 'aluno@cargalab.dev', senha: 'cargalab' };

    // Sem login: a rota responde 401 em todas.
    const sem = await postar('/api/execucoes', { url: protegida.url, cenario });
    const execSem = await aguardarFim(((await sem.json()) as { id: number }).id);
    expect(execSem.resumo).toMatchObject({ programadas: 10, sucessos: 0, falhasHttp: 10, porStatus: { '401': 10 } });

    // Testar login: confere e devolve o token mascarado.
    const teste = await postar('/api/login-alvo/testar', { autenticacao });
    expect(teste.status).toBe(200);
    const t = (await teste.json()) as { ok: boolean; token: string; caminhoToken: string; papeis: string[]; expiraEm: string };
    expect(t).toMatchObject({ ok: true, caminhoToken: 'accessToken', papeis: ['demonstracao'] });
    expect(t.token).toContain('…');
    expect(Date.parse(t.expiraEm)).toBeGreaterThan(Date.now());

    const errado = await postar('/api/login-alvo/testar', { autenticacao: { ...autenticacao, senha: 'errada' } });
    expect(errado.status).toBe(400);
    expect(((await errado.json()) as { erros: string[] }).erros.join()).toMatch(/401: Usuário ou senha incorretos/);

    // Com login: todas passam, e o histórico guarda o login sem a senha.
    const com = await postar('/api/execucoes', { nome: 'Com login', url: protegida.url, cenario, autenticacao });
    expect(com.status).toBe(201);
    const execCom = await aguardarFim(((await com.json()) as { id: number }).id);
    expect(execCom.resumo).toMatchObject({ programadas: 10, sucessos: 10, falhasHttp: 0 });
    expect(execCom.opcoes.autenticacao).toMatchObject({ url: protegida.login!.url, usuario: 'aluno@cargalab.dev' });
    expect(JSON.stringify(execCom)).not.toContain('cargalab"');
    expect(JSON.stringify(banco.db.prepare('SELECT opcoes_json FROM execucoes').all())).not.toContain('"senha"');

    // Login recusado: o teste não começa.
    const falha = await postar('/api/execucoes', { url: protegida.url, cenario, autenticacao: { ...autenticacao, senha: 'errada' } });
    expect(falha.status).toBe(400);
    expect(((await falha.json()) as { erros: string[] }).erros.join()).toMatch(/Falha no login antes do teste/);
  });

  it('recusa cenários inválidos e alvos externos', async () => {
    const negativo = await postar('/api/execucoes', {
      url: 'http://127.0.0.1:4000/produtos',
      cenario: { etapas: [{ perfil: 'afim', parametros: { a: 5, b: -2 }, duracao: 10 }] },
    });
    expect(negativo.status).toBe(400);
    expect(((await negativo.json()) as { erros: string[] }).erros.join()).toMatch(/negativa/);

    const externo = await postar('/api/execucoes', {
      url: 'https://example.com/',
      cenario: { etapas: [{ perfil: 'constante', parametros: { c: 1 }, duracao: 1 }] },
    });
    expect(externo.status).toBe(400);
    expect(((await externo.json()) as { erros: string[] }).erros.join()).toMatch(/endereços locais/);

    // O gateway do PlayTCG configurado é aceito mesmo sem CARGALAB_PERMITIR_EXTERNO (aqui o cenário é que falha).
    const cfg = (await (await fetch(`${base}/api/config`)).json()) as { alvos: { id: string; url: string }[] };
    const playtcg = await postar('/api/execucoes', {
      url: cfg.alvos.find((a) => a.id === 'playtcg-decks')!.url,
      cenario: { etapas: [{ perfil: 'constante', parametros: { c: -1 }, duracao: 1 }] },
    });
    expect(playtcg.status).toBe(400);
    expect(((await playtcg.json()) as { erros: string[] }).erros.join()).not.toMatch(/endereços locais/);
  });
});
