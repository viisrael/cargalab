import type { AddressInfo } from 'node:net';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { autenticarNoAlvo, lerCargaJwt, mascararToken, paraSalvar, validarConfigLogin, type ConfigLoginAlvo } from '../src/loginAlvo';

/** JWT de exemplo (assinatura falsa): só a carga importa aqui. */
function jwt(carga: Record<string, unknown>) {
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b({ alg: 'HS256', typ: 'JWT' })}.${b(carga)}.assinatura`;
}

const EXP = Math.floor(Date.now() / 1000) + 3600;
let servidor: Server;
let base: string;
let ultimoCorpo: unknown;
let ultimosCabecalhos: Record<string, string | string[] | undefined> = {};

const responder = (res: ServerResponse, status: number, corpo: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
};

beforeAll(async () => {
  servidor = createServer(async (req: IncomingMessage, res) => {
    let texto = '';
    for await (const p of req) texto += p;
    ultimoCorpo = texto ? JSON.parse(texto) : null;
    ultimosCabecalhos = req.headers;
    switch (req.url) {
      // Formato do AuthService do PlayTCG (AuthResult, camelCase).
      case '/playtcg':
        return responder(res, 200, {
          isSuccess: true,
          accessToken: jwt({ sub: 'u1', exp: EXP, role: 'authenticated' }),
          roles: ['Player'],
          expiresAt: new Date(EXP * 1000).toISOString(),
        });
      case '/aninhado':
        return responder(res, 200, { data: { token: 'abc.def.ghi' } });
      case '/supabase':
        return responder(res, 200, { access_token: jwt({ exp: EXP }), token_type: 'bearer', expires_at: EXP });
      case '/recusado':
        return responder(res, 200, { isSuccess: false, errorMessage: 'Invalid login credentials' });
      case '/senha-errada':
        return responder(res, 401, { error: 'Invalid username or password' });
      case '/sem-token':
        return responder(res, 200, { ok: true, usuario: 'x' });
      case '/html':
        return responder(res, 500, '<html>erro</html>');
      default:
        return responder(res, 404, {});
    }
  });
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(() => new Promise((r) => servidor.close(r)));

const config = (caminho: string, extra: Partial<ConfigLoginAlvo> = {}): ConfigLoginAlvo => ({
  url: `${base}${caminho}`,
  usuario: 'jogador@exemplo.com',
  senha: 'segredo',
  campoUsuario: 'email',
  campoSenha: 'password',
  caminhoToken: 'accessToken',
  ...extra,
});

describe('login na API alvo', () => {
  it('lê o token, a validade e os papéis no formato do PlayTCG', async () => {
    const r = await autenticarNoAlvo(config('/playtcg'));
    expect(ultimoCorpo).toEqual({ email: 'jogador@exemplo.com', password: 'segredo' });
    expect(r.caminhoUsado).toBe('accessToken');
    expect(lerCargaJwt(r.token)).toMatchObject({ sub: 'u1', exp: EXP });
    expect(r.expiraEm).toBe(new Date(EXP * 1000).toISOString());
    expect(r.papeis).toEqual(['Player', 'authenticated']);
  });

  it('usa os nomes de campo informados e segue caminhos com pontos', async () => {
    const r = await autenticarNoAlvo(config('/aninhado', { campoUsuario: 'usuario', campoSenha: 'senha', caminhoToken: 'data.token' }));
    expect(ultimoCorpo).toEqual({ usuario: 'jogador@exemplo.com', senha: 'segredo' });
    expect(r.token).toBe('abc.def.ghi');
  });

  it('procura nomes comuns quando o caminho informado não existe', async () => {
    const r = await autenticarNoAlvo(config('/supabase'));
    expect(r.caminhoUsado).toBe('access_token');
    expect(r.expiraEm).toBe(new Date(EXP * 1000).toISOString()); // expires_at em segundos
  });

  it('explica as falhas', async () => {
    await expect(autenticarNoAlvo(config('/senha-errada'))).rejects.toThrow('O login respondeu 401: Invalid username or password');
    await expect(autenticarNoAlvo(config('/recusado'))).rejects.toThrow('recusado: Invalid login credentials');
    await expect(autenticarNoAlvo(config('/sem-token'))).rejects.toThrow(/não encontrei o token.*ok, usuario/);
    await expect(autenticarNoAlvo(config('/html'))).rejects.toThrow('O login respondeu 500: <html>erro</html>');
    await expect(autenticarNoAlvo(config('/', { url: 'http://127.0.0.1:1/login' }))).rejects.toThrow(/Não foi possível conectar/);
  });

  it('envia os cabeçalhos extras no login e não salva os que parecem credencial', async () => {
    const cfg = config('/playtcg', { cabecalhos: { 'X-PlayTCG-Client': 'mobile-android', 'X-Api-Key': 'segredo' } });
    await autenticarNoAlvo(cfg);
    expect(ultimosCabecalhos['x-playtcg-client']).toBe('mobile-android');
    expect(ultimosCabecalhos['content-type']).toBe('application/json');
    const salvo = paraSalvar(cfg);
    expect(salvo.cabecalhos).toEqual({ 'X-PlayTCG-Client': 'mobile-android' });
    expect(JSON.stringify(salvo)).not.toContain('segredo');
    expect(validarConfigLogin({ usuario: 'a', senha: 'b', cabecalhos: { Host: 'x' } })).toEqual(['Cabeçalho de login inválido: Host']);
    expect(validarConfigLogin({ usuario: 'a', senha: 'b', cabecalhos: { 'X-A': 'linha\nquebrada' } })).toEqual(['Valor inválido no cabeçalho X-A.']);
  });

  it('confere os campos e mascara o token', () => {
    expect(validarConfigLogin({ usuario: 'a', senha: 'b' })).toEqual([]);
    expect(validarConfigLogin({ usuario: ' ', senha: '' })).toHaveLength(2);
    expect(validarConfigLogin({ usuario: 'a', senha: 'b', caminhoToken: 'a b' })).toEqual(['O caminho do token tem caracteres inválidos.']);
    expect(mascararToken('eyJhbGciOiJIUzI1NiJ9.carga.assinatura')).toBe('eyJhbGciOi…natura');
  });
});
