/**
 * API HTTP do servidor de controle. O navegador controla o teste; os
 * disparos acontecem aqui, no processo Node.js.
 */
import fs from 'node:fs';
import express, { type Request, type Response } from 'express';
import {
  analisarCenario,
  criarFuncaoCarga,
  LIMITES_PADRAO,
  type CenarioConfig,
  type Limites,
} from '@cargalab/matematica';
import { instalarAutenticacao, type ConfigAutenticacao } from './autenticacao';
import type { Banco, OpcoesSalvas } from './banco';
import { csvRequisicoes, csvSerie } from './csv';
import { Executor } from './executor';
import {
  autenticarNoAlvo,
  ErroLoginAlvo,
  mascararToken,
  normalizarConfigLogin,
  paraSalvar,
  validarConfigLogin,
  type ConfigLoginAlvo,
  type ResultadoLoginAlvo,
} from './loginAlvo';
import { calcularResumo, calcularSerie } from './resultados';

export interface ConfigServidor {
  banco: Banco;
  demoUrl: string;
  /** Gateway do PlayTCG, para os atalhos de rotas autenticadas (padrão: o DNS do ambiente de dev). */
  playtcgUrl?: string;
  permitirExterno: boolean;
  limites?: Limites;
  limitesExecucao?: { timeoutMaxMs: number; concorrenciaMaxima: number };
  /** Pasta com a interface já compilada (opcional). */
  pastaWeb?: string;
  /** Usuário e senha de acesso; sem isso, o acesso é livre (uso local). */
  autenticacao?: ConfigAutenticacao;
}

interface ExecucaoAtual {
  id: number;
  executor: Executor;
  demo: { ativo: boolean; ultimo: unknown; filaPorSegundo: number[]; timer: NodeJS.Timeout | null };
  ouvintes: Set<Response>;
}

const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
/** Ambiente de desenvolvimento do PlayTCG, pelo DNS público. */
export const PLAYTCG_PADRAO = 'https://dev-api-playtcg.t20tools.com';

export function criarApp(config: ConfigServidor) {
  const limites = config.limites ?? LIMITES_PADRAO;
  const limitesExecucao = config.limitesExecucao ?? { timeoutMaxMs: 30_000, concorrenciaMaxima: 500 };
  const { banco } = config;
  const demoOrigem = new URL(config.demoUrl).origin;
  const playtcgUrl = new URL(config.playtcgUrl ?? PLAYTCG_PADRAO);
  const playtcgOrigem = playtcgUrl.origin;
  let atual: ExecucaoAtual | null = null;
  /** Verdadeiro enquanto um teste faz o login antes de começar (evita dois testes ao mesmo tempo). */
  let iniciando = false;

  const app = express();
  // Atrás do proxy do Coolify (Traefik): usa X-Forwarded-For/Proto para o IP e o HTTPS.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/saude', (_req, res) => {
    res.json({ ok: true, executando: atual !== null });
  });
  instalarAutenticacao(app, config.autenticacao);

  /** Login sugerido para um alvo: ao escolher a rota, a interface liga a autenticação com estes campos. */
  interface LoginSugerido {
    url: string;
    campoUsuario: string;
    campoSenha: string;
    caminhoToken: string;
    cabecalhos?: Record<string, string>;
    usuarioExemplo?: string;
  }
  interface Alvo {
    id: string;
    grupo: string;
    nome: string;
    url: string;
    comportamento: string;
    login?: LoginSugerido;
  }

  const loginDemo: LoginSugerido = {
    url: `${demoOrigem}/login`,
    campoUsuario: 'email',
    campoSenha: 'password',
    caminhoToken: 'accessToken',
    usuarioExemplo: 'aluno@cargalab.dev',
  };
  // O PlayTCG entra pelo gateway (YARP). O hybrid-login aceita e-mail e senha e devolve o JWT do
  // Supabase em accessToken; o gateway valida esse JWT nas rotas com AuthorizationPolicy.
  // Fora do localhost o login exige o captcha do navegador (Turnstile). O app Android não tem
  // como resolvê-lo e se identifica com X-PlayTCG-Client: mobile-android, que o AuthService aceita
  // quando Captcha:AllowMobileClientBypass está ligado — e registra cada dispensa no log.
  const loginPlaytcg: LoginSugerido = {
    url: `${playtcgOrigem}/api/auth/hybrid-login`,
    campoUsuario: 'email',
    campoSenha: 'password',
    caminhoToken: 'accessToken',
    cabecalhos: { 'X-PlayTCG-Client': 'mobile-android' },
  };
  const LIMITE_PLAYTCG = 'Há limitadores por usuário no gateway e nos serviços: acima de poucos req/s com a mesma conta, a resposta é 429.';
  const rotaPlaytcg = (id: string, nome: string, caminho: string, comportamento: string, comLogin = true): Alvo => ({
    id: `playtcg-${id}`,
    grupo: `PlayTCG — ${playtcgUrl.host}`,
    nome: `PlayTCG — ${nome}`,
    url: `${playtcgOrigem}${caminho}`,
    comportamento: comLogin ? `${comportamento} Exige login. ${LIMITE_PLAYTCG}` : comportamento,
    login: comLogin ? loginPlaytcg : undefined,
  });

  const alvos: Alvo[] = [
    {
      id: 'rapida',
      grupo: 'API de demonstração',
      nome: 'Produtos — resposta rápida',
      url: `${demoOrigem}/produtos`,
      comportamento: 'Conferir o funcionamento básico do gerador.',
    },
    {
      id: 'lenta',
      grupo: 'API de demonstração',
      nome: 'Produtos — resposta com atraso',
      url: `${demoOrigem}/produtos/lento?atraso=300`,
      comportamento: 'Observar o efeito de respostas demoradas e timeouts. Altere ?atraso= na URL.',
    },
    {
      id: 'fila',
      grupo: 'API de demonstração',
      nome: 'Produtos — processamento com fila limitada',
      url: `${demoOrigem}/produtos/fila`,
      comportamento: 'Observar espera, acúmulo e rejeições (503) quando a demanda aumenta.',
    },
    {
      id: 'protegida',
      grupo: 'API de demonstração',
      nome: 'Produtos — rota que exige login',
      url: `${demoOrigem}/produtos/protegido`,
      comportamento: 'Responde 401 sem token. Usuário aluno@cargalab.dev, senha cargalab.',
      login: loginDemo,
    },
    rotaPlaytcg('decks', 'Meus decks', '/api/playerdecks/my', 'Lista os decks do usuário (serviço de torneios).'),
    rotaPlaytcg('nao-lidas', 'Notificações não lidas', '/api/notification/my/unread-count', 'Contador de notificações (serviço de notificações).'),
    rotaPlaytcg('notificacoes', 'Caixa de notificações', '/api/notification/my', 'Caixa de entrada do usuário (serviço de notificações).'),
    rotaPlaytcg('perfil', 'Meu perfil', '/api/users/user/me/profile', 'Perfil do usuário (serviço de usuários).'),
    rotaPlaytcg('ranking', 'Minhas temporadas no ranking', '/api/rankings/player/my-seasons', 'Temporadas do jogador (serviço de ranking).'),
    rotaPlaytcg('checkin', 'Check-ins pendentes', '/api/checkin/mine/pending', 'Check-ins em aberto do jogador (serviço de torneios).'),
    rotaPlaytcg('publicos', 'Torneios públicos (sem login)', '/api/Tournaments/public?pageNumber=1&pageSize=20', 'Lista pública de torneios, para comparar com as rotas autenticadas.', false),
  ];

  /** Lê e confere os dados de login enviados pela interface. */
  function lerLogin(dados: unknown): { config?: ConfigLoginAlvo; erros: string[] } {
    const d = (dados ?? {}) as Partial<ConfigLoginAlvo>;
    const { url, erro } = validarUrl(d.url);
    const erros = [...(erro ? [`URL de login: ${erro}`] : []), ...validarConfigLogin(d)];
    return erros.length || !url ? { erros } : { config: normalizarConfigLogin(d, url), erros };
  }

  function resumoLogin(r: ResultadoLoginAlvo) {
    return {
      ok: true,
      statusHttp: r.statusHttp,
      duracaoMs: r.duracaoMs,
      caminhoToken: r.caminhoUsado,
      token: mascararToken(r.token),
      expiraEm: r.expiraEm,
      papeis: r.papeis,
    };
  }

  function validarUrl(texto: unknown): { url?: string; erro?: string } {
    if (typeof texto !== 'string' || texto.trim() === '') return { erro: 'Informe a URL da API.' };
    let url: URL;
    try {
      url = new URL(texto.trim());
    } catch {
      return { erro: 'URL inválida.' };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { erro: 'Use uma URL http:// ou https://.' };
    // O gateway do PlayTCG configurado é sempre aceito; outros hosts externos dependem de CARGALAB_PERMITIR_EXTERNO.
    if (!config.permitirExterno && !HOSTS_LOCAIS.has(url.hostname) && url.host !== playtcgUrl.host) {
      return {
        erro: 'Por segurança, só são aceitos endereços locais (localhost). Defina CARGALAB_PERMITIR_EXTERNO=1 para testar APIs suas em outro endereço.',
      };
    }
    return { url: url.toString() };
  }

  function inteiroEntre(v: unknown, min: number, max: number, padrao: number): number {
    if (v === undefined || v === null || v === '') return padrao;
    const n = Number(v);
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n) < min || Math.round(n) > max ? NaN : Math.round(n);
  }

  function instantaneo(a: ExecucaoAtual) {
    const ex = a.executor;
    const agora = ex.agoraMs();
    const serie = calcularSerie(ex.registros, ex.duracaoProgramadaMs, ex.picoEmAndamentoPorSegundo, Math.max(agora, 1));
    if (a.demo.ativo) serie.forEach((s) => (s.filaDemo = a.demo.filaPorSegundo[s.segundo] ?? null));
    return {
      id: a.id,
      estado: ex.estado,
      decorridoMs: agora,
      duracaoMs: ex.duracaoProgramadaMs,
      emAndamento: ex.emAndamento,
      programadasAteAgora: ex.registros.filter((r) => r.programadoMs <= agora).length,
      resumo: calcularResumo(ex.registros),
      serie,
      demo: a.demo.ativo ? a.demo.ultimo : null,
    };
  }

  function enviarEvento(res: Response, evento: string, dados: unknown) {
    res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
  }

  async function iniciarMonitorDemo(a: ExecucaoAtual) {
    const ler = async () => {
      try {
        const estado = (await (await fetch(`${demoOrigem}/estado`)).json()) as { fila: { aguardando: number } };
        a.demo.ultimo = estado;
        const s = Math.floor(a.executor.agoraMs() / 1000);
        a.demo.filaPorSegundo[s] = Math.max(a.demo.filaPorSegundo[s] ?? 0, estado.fila.aguardando);
      } catch {
        /* a API de demonstração pode estar fora do ar; o teste continua */
      }
    };
    a.demo.timer = setInterval(ler, 250);
    await ler();
  }

  // ------------------------------------------------------------------ rotas

  app.get('/api/config', (_req, res) => {
    res.json({ demoUrl: demoOrigem, playtcgUrl: playtcgOrigem, alvos, permitirExterno: config.permitirExterno, limites, limitesExecucao });
  });

  app.get('/api/demo/estado', async (_req, res) => {
    try {
      res.json(await (await fetch(`${demoOrigem}/estado`)).json());
    } catch {
      res.status(502).json({ erro: `A API de demonstração não respondeu em ${demoOrigem}.` });
    }
  });

  app.post('/api/demo/config', async (req, res) => {
    try {
      const r = await fetch(`${demoOrigem}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body ?? {}),
      });
      res.status(r.status).json(await r.json());
    } catch {
      res.status(502).json({ erro: `A API de demonstração não respondeu em ${demoOrigem}.` });
    }
  });

  // Faz o login na API alvo sem iniciar teste, para conferir usuário, senha e onde está o token.
  app.post('/api/login-alvo/testar', async (req, res) => {
    const { config: login, erros } = lerLogin(req.body?.autenticacao);
    if (!login) return void res.status(400).json({ erros });
    try {
      res.json(resumoLogin(await autenticarNoAlvo(login)));
    } catch (e) {
      res.status(e instanceof ErroLoginAlvo ? 400 : 500).json({ erros: [(e as Error).message] });
    }
  });

  app.post('/api/analise', (req, res) => {
    res.json(analisarCenario(req.body?.cenario as CenarioConfig, limites));
  });

  app.get('/api/execucoes', (_req, res) => {
    res.json(banco.listarExecucoes());
  });

  app.get('/api/execucoes/atual', (_req, res) => {
    res.json(atual ? { id: atual.id } : null);
  });

  app.post('/api/execucoes', async (req: Request, res: Response) => {
    if (atual || iniciando) {
      return void res.status(409).json({ erros: ['Já existe um teste em execução. Aguarde ou interrompa-o.'], id: atual?.id });
    }

    const corpo = req.body ?? {};
    const erros: string[] = [];
    const { url, erro } = validarUrl(corpo.url);
    if (erro) erros.push(erro);

    const opcoes: OpcoesSalvas = {
      timeoutMs: inteiroEntre(corpo.opcoes?.timeoutMs, 100, limitesExecucao.timeoutMaxMs, 2000),
      maxConcorrentes: inteiroEntre(corpo.opcoes?.maxConcorrentes, 1, limitesExecucao.concorrenciaMaxima, 100),
      toleranciaAtrasoMs: inteiroEntre(corpo.opcoes?.toleranciaAtrasoMs, 10, 5000, 500),
    };
    if (Number.isNaN(opcoes.timeoutMs)) erros.push(`O timeout deve estar entre 100 e ${limitesExecucao.timeoutMaxMs} ms.`);
    if (Number.isNaN(opcoes.maxConcorrentes)) {
      erros.push(`O limite de requisições simultâneas deve estar entre 1 e ${limitesExecucao.concorrenciaMaxima}.`);
    }
    if (Number.isNaN(opcoes.toleranciaAtrasoMs)) erros.push('A tolerância de atraso deve estar entre 10 e 5000 ms.');

    // Autenticação na API alvo (opcional): o login acontece uma vez, antes do primeiro disparo.
    let login: ConfigLoginAlvo | undefined;
    if (corpo.autenticacao) {
      const lido = lerLogin(corpo.autenticacao);
      erros.push(...lido.erros);
      login = lido.config;
    }

    const cenario = corpo.cenario as CenarioConfig;
    const analise = analisarCenario(cenario, limites);
    erros.push(...analise.erros);
    if (erros.length > 0 || !analise.analise || !url) return void res.status(400).json({ erros });

    let cabecalhos: Record<string, string> | undefined;
    if (login) {
      iniciando = true;
      try {
        const r = await autenticarNoAlvo(login);
        const fimDoTeste = Date.now() + analise.analise.duracaoTotal * 1000 + opcoes.timeoutMs;
        if (r.expiraEm && Date.parse(r.expiraEm) < fimDoTeste) {
          return void res.status(400).json({
            erros: [`O token do login vale até ${new Date(r.expiraEm).toLocaleTimeString('pt-BR')}, antes do fim do teste. Reduza a duração.`],
          });
        }
        cabecalhos = { Authorization: `Bearer ${r.token}` };
      } catch (e) {
        return void res.status(400).json({ erros: [`Falha no login antes do teste. ${(e as Error).message}`] });
      } finally {
        iniciando = false;
      }
      // A senha não é salva: o histórico guarda só onde e com quem o login foi feito.
      opcoes.autenticacao = paraSalvar(login);
    }

    const nome = typeof corpo.nome === 'string' && corpo.nome.trim() ? corpo.nome.trim().slice(0, 120) : 'Cenário sem nome';
    const executor = new Executor({ url, cenario, ...opcoes, cabecalhos, limites });
    const id = banco.criarExecucao({
      nome,
      cenario,
      alvoUrl: url,
      opcoes,
      totalPrevisto: analise.analise.totalPrevisto,
      programadas: analise.analise.totalProgramado,
    });
    const a: ExecucaoAtual = {
      id,
      executor,
      demo: { ativo: new URL(url).origin === demoOrigem, ultimo: null, filaPorSegundo: [], timer: null },
      ouvintes: new Set(),
    };
    atual = a;

    if (a.demo.ativo) {
      await fetch(`${demoOrigem}/estado/zerar`, { method: 'POST' }).catch(() => undefined);
      await iniciarMonitorDemo(a);
    }

    executor.once('fim', (estado) => {
      if (a.demo.timer) clearInterval(a.demo.timer);
      try {
        const serie = calcularSerie(executor.registros, executor.duracaoProgramadaMs, executor.picoEmAndamentoPorSegundo);
        if (a.demo.ativo) serie.forEach((s) => (s.filaDemo = a.demo.filaPorSegundo[s.segundo] ?? null));
        banco.finalizarExecucao(id, {
          estado,
          duracaoRealMs: executor.fimMs ?? executor.agoraMs(),
          resumo: calcularResumo(executor.registros),
          serie,
          registros: executor.registros,
        });
      } catch (e) {
        console.error('Falha ao salvar a execução', e);
        banco.marcarErro(id);
      }
      for (const ouvinte of a.ouvintes) {
        enviarEvento(ouvinte, 'progresso', instantaneo(a));
        enviarEvento(ouvinte, 'fim', { id, estado });
        ouvinte.end();
      }
      atual = null;
    });

    void executor.iniciar();
    res.status(201).json({ id, programadas: analise.analise.totalProgramado, totalPrevisto: analise.analise.totalPrevisto });
  });

  app.get('/api/execucoes/:id/eventos', (req, res) => {
    const id = Number(req.params.id);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const a = atual;
    if (!a || a.id !== id) {
      enviarEvento(res, 'fim', { id, estado: banco.obterExecucao(id)?.estado ?? 'desconhecida' });
      res.end();
      return;
    }
    a.ouvintes.add(res);
    enviarEvento(res, 'progresso', instantaneo(a));
    const timer = setInterval(() => {
      if (atual === a) enviarEvento(res, 'progresso', instantaneo(a));
    }, 250);
    req.on('close', () => {
      clearInterval(timer);
      a.ouvintes.delete(res);
    });
  });

  app.post('/api/execucoes/:id/parar', (req, res) => {
    const id = Number(req.params.id);
    if (!atual || atual.id !== id) return void res.status(404).json({ erros: ['Este teste não está em execução.'] });
    atual.executor.interromper();
    res.json({ id, estado: 'interrompendo' });
  });

  app.get('/api/execucoes/:id', (req, res) => {
    const exec = banco.obterExecucao(Number(req.params.id));
    if (!exec) return void res.status(404).json({ erros: ['Execução não encontrada.'] });
    res.json(exec);
  });

  app.get('/api/execucoes/:id/csv', (req, res) => {
    const id = Number(req.params.id);
    const exec = banco.obterExecucao(id);
    if (!exec || exec.estado === 'executando') return void res.status(404).json({ erros: ['Execução não encontrada ou ainda em andamento.'] });
    const tipo = req.query.tipo === 'segundos' ? 'segundos' : 'requisicoes';
    let corpo: string;
    if (tipo === 'segundos') {
      const f = criarFuncaoCarga(exec.cenario);
      // Taxa média programada no segundo s: N(s+1) − N(s), dividida pela largura do intervalo.
      const taxa = (s: number) => {
        const fim = Math.min(s + 1, f.duracaoTotal);
        return fim > s ? (f.acumulado(fim) - f.acumulado(s)) / (fim - s) : 0;
      };
      corpo = csvSerie(exec.serie ?? [], taxa);
    } else {
      corpo = csvRequisicoes(banco.listarRequisicoes(id));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cargalab-execucao-${id}-${tipo}.csv"`);
    res.send(corpo);
  });

  app.delete('/api/execucoes/:id', (req, res) => {
    const id = Number(req.params.id);
    if (atual?.id === id) return void res.status(409).json({ erros: ['Interrompa o teste antes de excluí-lo.'] });
    if (!banco.excluirExecucao(id)) return void res.status(404).json({ erros: ['Execução não encontrada.'] });
    res.status(204).end();
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ erros: ['Rota não encontrada.'] });
  });

  if (config.pastaWeb && fs.existsSync(config.pastaWeb)) {
    app.use(express.static(config.pastaWeb));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile('index.html', { root: config.pastaWeb }));
  }

  return {
    app,
    execucaoAtual: () => atual,
    async encerrar() {
      if (atual) {
        atual.executor.interromper();
        await atual.executor.aguardar();
      }
    },
  };
}
