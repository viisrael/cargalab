import type { AutenticacaoAlvo, ConfigServidor, EstadoDemo, Execucao, ItemHistorico, Rascunho, ResultadoLoginAlvo } from './tipos';

export class ErroApi extends Error {
  constructor(readonly erros: string[], readonly status: number) {
    super(erros.join(' '));
  }
}

let aoPerderSessao: (() => void) | null = null;

/** Chamado quando o servidor responde 401 (sessão expirada ou ausente). */
export function definirAoPerderSessao(fn: () => void) {
  aoPerderSessao = fn;
}

export interface Sessao {
  autenticacaoAtiva: boolean;
  autenticado: boolean;
  usuario: string | null;
}

async function requisitar<T>(rota: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(rota, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
    });
  } catch {
    throw new ErroApi(['Não foi possível falar com o servidor do CargaLab (porta 3001). Ele está em execução?'], 0);
  }
  if (res.status === 204) return undefined as T;
  const corpo = await res.json().catch(() => ({}));
  if (res.status === 401 && corpo.autenticacao) aoPerderSessao?.();
  if (!res.ok) throw new ErroApi(corpo.erros ?? [corpo.erro ?? `Erro ${res.status}`], res.status);
  return corpo as T;
}

/** "Nome: valor" por linha → objeto. Linhas vazias ou sem ":" são ignoradas. */
export function lerCabecalhos(texto: string | undefined): Record<string, string> {
  const r: Record<string, string> = {};
  for (const linha of (texto ?? '').split(/\r?\n/)) {
    const i = linha.indexOf(':');
    if (i > 0) r[linha.slice(0, i).trim()] = linha.slice(i + 1).trim();
  }
  return r;
}

export function escreverCabecalhos(c: Record<string, string> | undefined): string {
  return Object.entries(c ?? {})
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

/** Corpo de login enviado ao servidor (sem o campo "ativa"). */
const corpoLogin = ({ ativa: _ativa, cabecalhos, ...resto }: AutenticacaoAlvo) => ({ ...resto, cabecalhos: lerCabecalhos(cabecalhos) });

export const api = {
  sessao: () => requisitar<Sessao>('/api/sessao'),
  entrar: (usuario: string, senha: string) =>
    requisitar<{ autenticado: boolean }>('/api/login', { method: 'POST', body: JSON.stringify({ usuario, senha }) }),
  sair: () => requisitar<unknown>('/api/logout', { method: 'POST' }),
  config: () => requisitar<ConfigServidor>('/api/config'),
  estadoDemo: () => requisitar<EstadoDemo>('/api/demo/estado'),
  configurarDemo: (dados: Partial<{ atrasoPadraoMs: number; trabalhadores: number; tempoProcessamentoMs: number; capacidade: number }>) =>
    requisitar<EstadoDemo>('/api/demo/config', { method: 'POST', body: JSON.stringify(dados) }),
  execucaoAtual: () => requisitar<{ id: number } | null>('/api/execucoes/atual'),
  iniciar: (r: Rascunho) =>
    requisitar<{ id: number; programadas: number }>('/api/execucoes', {
      method: 'POST',
      body: JSON.stringify({
        nome: r.nome,
        url: r.url,
        cenario: r.cenario,
        opcoes: { timeoutMs: r.opcoes.timeoutMs, maxConcorrentes: r.opcoes.maxConcorrentes, toleranciaAtrasoMs: r.opcoes.toleranciaAtrasoMs },
        autenticacao: r.autenticacao?.ativa ? corpoLogin(r.autenticacao) : undefined,
      }),
    }),
  testarLogin: (a: AutenticacaoAlvo) =>
    requisitar<ResultadoLoginAlvo>('/api/login-alvo/testar', { method: 'POST', body: JSON.stringify({ autenticacao: corpoLogin(a) }) }),
  parar: (id: number) => requisitar<unknown>(`/api/execucoes/${id}/parar`, { method: 'POST' }),
  execucao: (id: number) => requisitar<Execucao>(`/api/execucoes/${id}`),
  historico: () => requisitar<ItemHistorico[]>('/api/execucoes'),
  excluir: (id: number) => requisitar<void>(`/api/execucoes/${id}`, { method: 'DELETE' }),
  urlCsv: (id: number, tipo: 'requisicoes' | 'segundos') => `/api/execucoes/${id}/csv?tipo=${tipo}`,
  urlEventos: (id: number) => `/api/execucoes/${id}/eventos`,
};
