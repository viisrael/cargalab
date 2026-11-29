import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirBanco, type Banco } from '../src/banco';
import { criarApp } from '../src/app';
import { criarToken, validarToken } from '../src/autenticacao';

let banco: Banco;
let servidor: Server;
let base: string;

beforeAll(async () => {
  banco = abrirBanco(':memory:');
  const { app } = criarApp({
    banco,
    demoUrl: 'http://127.0.0.1:4999',
    permitirExterno: false,
    autenticacao: { usuario: 'professor', senha: 'senha-de-teste-123', segredo: 'segredo' },
  });
  servidor = createServer(app);
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise((r) => servidor.close(r));
  banco.fechar();
});

const login = (usuario: string, senha: string) =>
  fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario, senha }),
  });

describe('token de sessão', () => {
  it('valida a assinatura e a validade', () => {
    const token = criarToken('professor', 'segredo', 60_000, 1000);
    expect(validarToken(token, 'segredo', 2000)).toBe('professor');
    expect(validarToken(token, 'outro-segredo', 2000)).toBeNull();
    expect(validarToken(token, 'segredo', 1000 + 60_001)).toBeNull();
    const [carga, assinatura] = token.split('.');
    const adulterada = Buffer.from(JSON.stringify({ u: 'admin', exp: 9e15 })).toString('base64url');
    expect(validarToken(`${adulterada}.${assinatura}`, 'segredo')).toBeNull();
    expect(validarToken(`${carga}.`, 'segredo')).toBeNull();
  });
});

describe('acesso com usuário e senha', () => {
  it('bloqueia a API sem sessão, mas deixa saúde e sessão livres', async () => {
    expect((await fetch(`${base}/api/config`)).status).toBe(401);
    expect((await fetch(`${base}/api/execucoes`)).status).toBe(401);
    expect((await fetch(`${base}/api/saude`)).status).toBe(200);
    const sessao = await (await fetch(`${base}/api/sessao`)).json();
    expect(sessao).toMatchObject({ autenticacaoAtiva: true, autenticado: false });
  });

  it('recusa senha errada e aceita a correta com cookie HttpOnly', async () => {
    expect((await login('professor', 'errada')).status).toBe(401);
    const res = await login('professor', 'senha-de-teste-123');
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^cargalab_sessao=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');

    const comCookie = { headers: { cookie: cookie.split(';')[0] } };
    expect((await fetch(`${base}/api/config`, comCookie)).status).toBe(200);
    const sessao = await (await fetch(`${base}/api/sessao`, comCookie)).json();
    expect(sessao).toMatchObject({ autenticado: true, usuario: 'professor' });

    const sair = await fetch(`${base}/api/logout`, { method: 'POST', ...comCookie });
    expect(sair.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('bloqueia após 5 tentativas erradas', async () => {
    const status: number[] = [];
    for (let i = 0; i < 6; i++) status.push((await login('x', 'y')).status);
    expect(status.at(-1)).toBe(429);
    expect((await login('professor', 'senha-de-teste-123')).status).toBe(429);
  });
});
