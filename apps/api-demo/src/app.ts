/**
 * API de demonstração do CargaLab.
 *
 * Três comportamentos controlados, para que os testes sejam repetíveis:
 *   GET /produtos         resposta rápida
 *   GET /produtos/lento   resposta com atraso configurável (?atraso=ms&variacao=ms)
 *   GET /produtos/fila    processamento com fila limitada (trabalhadores, tempo e capacidade)
 *   POST /login           devolve um token para o usuário de demonstração
 *   GET /produtos/protegido  resposta rápida, mas só com "Authorization: Bearer <token>"
 *
 * Os atrasos e limites são simulados; as requisições HTTP são reais.
 */
import crypto from 'node:crypto';
import http from 'node:http';

/** Usuário fixo da demonstração: não protege nada, só permite exercitar o login. */
export const USUARIO_DEMO = { email: 'aluno@cargalab.dev', senha: 'cargalab' };
const VALIDADE_TOKEN_MS = 60 * 60 * 1000;

export interface ConfigFila {
  /** Quantas requisições são processadas ao mesmo tempo. */
  trabalhadores: number;
  /** Tempo de processamento de cada requisição (ms). */
  tempoProcessamentoMs: number;
  /** Quantas requisições podem aguardar na fila; além disso, 503. */
  capacidade: number;
}

export interface ConfigDemo {
  atrasoPadraoMs: number;
  fila: ConfigFila;
}

export const CONFIG_PADRAO: ConfigDemo = {
  atrasoPadraoMs: 300,
  fila: { trabalhadores: 4, tempoProcessamentoMs: 200, capacidade: 20 },
};

const PRODUTOS = [
  { id: 1, nome: 'Caderno universitário', preco: 24.9 },
  { id: 2, nome: 'Calculadora científica', preco: 89.0 },
  { id: 3, nome: 'Kit de canetas', preco: 15.5 },
  { id: 4, nome: 'Mochila', preco: 149.9 },
  { id: 5, nome: 'Livro de Cálculo I', preco: 210.0 },
  { id: 6, nome: 'Régua de 30 cm', preco: 4.5 },
  { id: 7, nome: 'Marca-texto', preco: 6.9 },
  { id: 8, nome: 'Pendrive 64 GB', preco: 39.9 },
];

interface ItemFila {
  chegada: number;
  res: http.ServerResponse;
}

export interface EstadoDemo {
  recebidas: number;
  rapidas: number;
  lentas: number;
  protegidas: { autorizadas: number; negadas: number; logins: number };
  fila: {
    atendidas: number;
    rejeitadas: number;
    emProcessamento: number;
    aguardando: number;
    maiorFila: number;
    abandonadas: number;
  };
  config: ConfigDemo;
}

function json(res: http.ServerResponse, status: number, corpo: unknown, cabecalhos: Record<string, string> = {}) {
  if (res.writableEnded || res.destroyed) return;
  const texto = JSON.stringify(corpo);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(texto),
    'Access-Control-Allow-Origin': '*',
    ...cabecalhos,
  });
  res.end(texto);
}

function numeroDe(valor: string | null, padrao: number, min: number, max: number): number {
  if (valor === null || valor.trim() === '') return padrao;
  const n = Number(valor);
  if (!Number.isFinite(n)) return padrao;
  return Math.min(Math.max(n, min), max);
}

async function lerCorpo(req: http.IncomingMessage): Promise<unknown> {
  let texto = '';
  for await (const parte of req) {
    texto += parte;
    if (texto.length > 10_000) throw new Error('Corpo muito grande');
  }
  return texto ? JSON.parse(texto) : {};
}

export function criarApiDemo(configInicial: Partial<ConfigDemo> = {}) {
  const config: ConfigDemo = {
    atrasoPadraoMs: configInicial.atrasoPadraoMs ?? CONFIG_PADRAO.atrasoPadraoMs,
    fila: { ...CONFIG_PADRAO.fila, ...configInicial.fila },
  };

  const estadoZerado = () => ({
    recebidas: 0,
    rapidas: 0,
    lentas: 0,
    protegidas: { autorizadas: 0, negadas: 0, logins: 0 },
    fila: { atendidas: 0, rejeitadas: 0, maiorFila: 0, abandonadas: 0 },
  });
  /** Token → instante em que deixa de valer. */
  const tokens = new Map<string, number>();
  const tokenValido = (req: http.IncomingMessage) => {
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    const validade = tipo?.toLowerCase() === 'bearer' && token ? tokens.get(token) : undefined;
    return validade !== undefined && validade > Date.now();
  };
  let contadores = estadoZerado();
  let emProcessamento = 0;
  const fila: ItemFila[] = [];
  const timers = new Set<NodeJS.Timeout>();

  const agendar = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  function processar(item: ItemFila) {
    emProcessamento++;
    const inicio = Date.now();
    agendar(config.fila.tempoProcessamentoMs, () => {
      emProcessamento--;
      if (item.res.destroyed) {
        contadores.fila.abandonadas++;
      } else {
        contadores.fila.atendidas++;
        json(item.res, 200, PRODUTOS, {
          'X-Espera-Fila-Ms': String(inicio - item.chegada),
          'X-Processamento-Ms': String(Date.now() - inicio),
        });
      }
      const proximo = fila.shift();
      if (proximo) processar(proximo);
    });
  }

  function rotaFila(req: http.IncomingMessage, res: http.ServerResponse) {
    const item: ItemFila = { chegada: Date.now(), res };
    if (emProcessamento < config.fila.trabalhadores) {
      processar(item);
      return;
    }
    if (fila.length >= config.fila.capacidade) {
      contadores.fila.rejeitadas++;
      json(res, 503, { erro: 'Fila cheia', capacidade: config.fila.capacidade }, { 'Retry-After': '1' });
      return;
    }
    fila.push(item);
    contadores.fila.maiorFila = Math.max(contadores.fila.maiorFila, fila.length);
    // Se o cliente desistir enquanto espera, libera o lugar na fila.
    req.on('close', () => {
      const i = fila.indexOf(item);
      if (i >= 0 && !res.writableEnded) {
        fila.splice(i, 1);
        contadores.fila.abandonadas++;
      }
    });
  }

  const estado = (): EstadoDemo => ({
    recebidas: contadores.recebidas,
    rapidas: contadores.rapidas,
    lentas: contadores.lentas,
    protegidas: { ...contadores.protegidas },
    fila: { ...contadores.fila, emProcessamento, aguardando: fila.length },
    config: { atrasoPadraoMs: config.atrasoPadraoMs, fila: { ...config.fila } },
  });

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const rota = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    try {
      if (req.method === 'GET' && rota.startsWith('/produtos')) contadores.recebidas++;

      if (req.method === 'GET' && rota === '/produtos') {
        contadores.rapidas++;
        return json(res, 200, PRODUTOS);
      }

      if (req.method === 'GET' && rota === '/produtos/lento') {
        contadores.lentas++;
        const atraso = numeroDe(url.searchParams.get('atraso'), config.atrasoPadraoMs, 0, 30_000);
        const variacao = numeroDe(url.searchParams.get('variacao'), 0, 0, 10_000);
        const total = Math.max(0, atraso + (Math.random() * 2 - 1) * variacao);
        agendar(total, () => json(res, 200, PRODUTOS, { 'X-Atraso-Ms': String(Math.round(total)) }));
        return;
      }

      if (req.method === 'GET' && rota === '/produtos/fila') return rotaFila(req, res);

      if (req.method === 'GET' && rota === '/produtos/protegido') {
        if (!tokenValido(req)) {
          contadores.protegidas.negadas++;
          return json(res, 401, { erro: 'Token ausente ou inválido' }, { 'WWW-Authenticate': 'Bearer' });
        }
        contadores.protegidas.autorizadas++;
        return json(res, 200, PRODUTOS);
      }

      if (req.method === 'POST' && rota === '/login') {
        const corpo = (await lerCorpo(req)) as { email?: unknown; password?: unknown };
        if (corpo.email !== USUARIO_DEMO.email || corpo.password !== USUARIO_DEMO.senha) {
          return json(res, 401, { erro: 'Usuário ou senha incorretos' });
        }
        contadores.protegidas.logins++;
        const token = crypto.randomBytes(24).toString('base64url');
        const expira = Date.now() + VALIDADE_TOKEN_MS;
        tokens.set(token, expira);
        return json(res, 200, { accessToken: token, expiresAt: new Date(expira).toISOString(), roles: ['demonstracao'] });
      }

      if (req.method === 'GET' && (rota === '/' || rota === '/saude')) {
        return json(res, 200, { servico: 'CargaLab — API de demonstração', ok: true });
      }

      if (req.method === 'GET' && rota === '/estado') return json(res, 200, estado());

      if (req.method === 'POST' && rota === '/estado/zerar') {
        contadores = estadoZerado();
        return json(res, 200, estado());
      }

      if (req.method === 'POST' && rota === '/config') {
        const corpo = (await lerCorpo(req)) as Partial<ConfigDemo> & Partial<ConfigFila>;
        const f = { ...corpo.fila, ...corpo } as Partial<ConfigFila> & { atrasoPadraoMs?: number };
        const inteiro = (v: unknown, min: number, max: number, atual: number) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), min), max) : atual;
        config.atrasoPadraoMs = inteiro(f.atrasoPadraoMs, 0, 30_000, config.atrasoPadraoMs);
        config.fila.trabalhadores = inteiro(f.trabalhadores, 1, 1000, config.fila.trabalhadores);
        config.fila.tempoProcessamentoMs = inteiro(f.tempoProcessamentoMs, 0, 30_000, config.fila.tempoProcessamentoMs);
        config.fila.capacidade = inteiro(f.capacidade, 0, 100_000, config.fila.capacidade);
        return json(res, 200, estado());
      }

      return json(res, 404, { erro: 'Rota não encontrada' });
    } catch (e) {
      return json(res, 400, { erro: (e as Error).message });
    }
  });

  servidor.keepAliveTimeout = 10_000;

  return {
    servidor,
    estado,
    config,
    async fechar() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      servidor.closeAllConnections();
      await new Promise<void>((resolve) => servidor.close(() => resolve()));
    },
  };
}

export type ApiDemo = ReturnType<typeof criarApiDemo>;
