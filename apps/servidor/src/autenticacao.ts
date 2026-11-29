/**
 * Acesso por usuário e senha.
 *
 * As credenciais vêm de variáveis de ambiente. Após o login, o navegador
 * recebe um cookie HttpOnly com um token assinado por HMAC-SHA256
 * (usuário + validade). Sem credenciais configuradas, o acesso é livre
 * (uso local).
 */
import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';

export interface ConfigAutenticacao {
  usuario: string;
  senha: string;
  /** Chave usada para assinar o cookie de sessão. */
  segredo: string;
  duracaoHoras?: number;
}

const COOKIE = 'cargalab_sessao';
const ROTAS_LIVRES = new Set(['/api/login', '/api/logout', '/api/sessao', '/api/saude']);
const MAX_FALHAS = 5;
const BLOQUEIO_MS = 5 * 60 * 1000;

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const hmac = (segredo: string, dados: string) => crypto.createHmac('sha256', segredo).update(dados).digest();
const hash = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest();

/** Comparação em tempo constante (evita descobrir a senha pelo tempo de resposta). */
function iguais(a: string, b: string): boolean {
  return crypto.timingSafeEqual(hash(a), hash(b));
}

function lerCookie(req: Request, nome: string): string | null {
  const cabecalho = req.headers.cookie;
  if (!cabecalho) return null;
  for (const parte of cabecalho.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function criarToken(usuario: string, segredo: string, duracaoMs: number, agora = Date.now()): string {
  const carga = b64(JSON.stringify({ u: usuario, exp: agora + duracaoMs }));
  return `${carga}.${b64(hmac(segredo, carga))}`;
}

export function validarToken(token: string | null, segredo: string, agora = Date.now()): string | null {
  if (!token) return null;
  const [carga, assinatura] = token.split('.');
  if (!carga || !assinatura) return null;
  const esperada = hmac(segredo, carga);
  const recebida = Buffer.from(assinatura, 'base64url');
  if (recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')) as { u: string; exp: number };
    return typeof exp === 'number' && exp > agora ? u : null;
  } catch {
    return null;
  }
}

export function instalarAutenticacao(app: Express, config?: ConfigAutenticacao) {
  const duracaoMs = (config?.duracaoHoras ?? 12) * 3600 * 1000;
  const falhas = new Map<string, { quantidade: number; bloqueadoAte: number }>();

  const usuarioDaSessao = (req: Request) => (config ? validarToken(lerCookie(req, COOKIE), config.segredo) : null);

  const definirCookie = (req: Request, res: Response, valor: string, maxAgeMs: number) => {
    const partes = [
      `${COOKIE}=${encodeURIComponent(valor)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
    ];
    if (req.secure) partes.push('Secure');
    res.setHeader('Set-Cookie', partes.join('; '));
  };

  app.get('/api/sessao', (req, res) => {
    const usuario = usuarioDaSessao(req);
    res.json({ autenticacaoAtiva: Boolean(config), autenticado: !config || Boolean(usuario), usuario });
  });

  app.post('/api/login', (req, res) => {
    if (!config) return void res.json({ autenticado: true });
    const ip = req.ip ?? 'desconhecido';
    const agora = Date.now();
    let registro = falhas.get(ip);
    if (registro && registro.bloqueadoAte !== 0 && registro.bloqueadoAte <= agora) registro = undefined; // bloqueio expirou
    if (registro && registro.bloqueadoAte > agora) {
      const minutos = Math.ceil((registro.bloqueadoAte - agora) / 60000);
      return void res.status(429).json({ erros: [`Muitas tentativas. Tente novamente em ${minutos} min.`] });
    }
    const { usuario, senha } = (req.body ?? {}) as { usuario?: unknown; senha?: unknown };
    const ok =
      typeof usuario === 'string' && typeof senha === 'string' && iguais(usuario, config.usuario) && iguais(senha, config.senha);
    if (!ok) {
      const quantidade = (registro?.quantidade ?? 0) + 1;
      falhas.set(ip, { quantidade, bloqueadoAte: quantidade >= MAX_FALHAS ? agora + BLOQUEIO_MS : 0 });
      return void res.status(401).json({ erros: ['Usuário ou senha incorretos.'] });
    }
    falhas.delete(ip);
    definirCookie(req, res, criarToken(config.usuario, config.segredo, duracaoMs), duracaoMs);
    res.json({ autenticado: true, usuario: config.usuario });
  });

  app.post('/api/logout', (req, res) => {
    definirCookie(req, res, '', 0);
    res.json({ autenticado: false });
  });

  // Protege as demais rotas da API. Os arquivos estáticos da interface são livres:
  // sem sessão, a interface mostra a tela de login.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!config || !req.path.startsWith('/api') || ROTAS_LIVRES.has(req.path)) return next();
    if (usuarioDaSessao(req)) return next();
    res.status(401).json({ erros: ['Faça login para continuar.'], autenticacao: true });
  });
}
