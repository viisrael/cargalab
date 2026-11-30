/** Formatos de dados trocados com o servidor (espelham apps/servidor). */
import type { CenarioConfig, Limites, TipoPerfil } from '@cargalab/matematica';

/** Login que a interface liga sozinha quando a rota é escolhida. */
export interface LoginSugerido {
  url: string;
  campoUsuario: string;
  campoSenha: string;
  caminhoToken: string;
  cabecalhos?: Record<string, string>;
  usuarioExemplo?: string;
}

export interface Alvo {
  id: string;
  grupo: string;
  nome: string;
  url: string;
  comportamento: string;
  login?: LoginSugerido;
}

export interface ConfigServidor {
  demoUrl: string;
  playtcgUrl: string;
  alvos: Alvo[];
  permitirExterno: boolean;
  limites: Limites;
  limitesExecucao: { timeoutMaxMs: number; concorrenciaMaxima: number };
}

/** Login na API alvo, feito pelo servidor antes do teste. */
export interface AutenticacaoAlvo {
  /** Desligada, o teste roda sem login (como antes). */
  ativa: boolean;
  /** URL que recebe o POST com usuário e senha. */
  url: string;
  usuario: string;
  /** Só fica na memória da página: não é salva no navegador nem no histórico. */
  senha: string;
  campoUsuario: string;
  campoSenha: string;
  caminhoToken: string;
  /** Cabeçalhos extras do POST de login, um por linha ("Nome: valor"). */
  cabecalhos?: string;
}

/** O que o histórico guarda do login: tudo, menos a senha. */
export type AutenticacaoSalva = Omit<AutenticacaoAlvo, 'ativa' | 'senha' | 'cabecalhos'> & { cabecalhos?: Record<string, string> };

export interface ResultadoLoginAlvo {
  ok: true;
  statusHttp: number;
  duracaoMs: number;
  caminhoToken: string;
  /** Token mascarado (início…fim). */
  token: string;
  expiraEm: string | null;
  papeis: string[];
}

export interface OpcoesExecucao {
  timeoutMs: number;
  maxConcorrentes: number;
  toleranciaAtrasoMs: number;
  autenticacao?: AutenticacaoSalva;
}

export interface Resumo {
  programadas: number;
  enviadas: number;
  naoEnviadas: number;
  naoEnviadasPorMotivo: { limite_concorrencia: number; atraso_gerador: number };
  naoIniciadas: number;
  emAndamento: number;
  sucessos: number;
  falhasHttp: number;
  respostasHttp: number;
  porStatus: Record<string, number>;
  errosConexao: number;
  errosPorMotivo: Record<string, number>;
  timeouts: number;
  canceladas: number;
  latenciaMediaMs: number | null;
  latenciaP95Ms: number | null;
  latenciaMinMs: number | null;
  latenciaMaxMs: number | null;
  atrasoDisparoMedioMs: number | null;
  atrasoDisparoMaxMs: number | null;
  taxaSucesso: number | null;
}

export interface SegundoSerie {
  segundo: number;
  programadas: number;
  enviadas: number;
  naoEnviadas: number;
  naoIniciadas: number;
  sucessos: number;
  falhasHttp: number;
  errosConexao: number;
  timeouts: number;
  canceladas: number;
  concluidas: number;
  latenciaMediaMs: number | null;
  latenciaP95Ms: number | null;
  picoEmAndamento: number;
  filaDemo?: number | null;
}

export type EstadoExecucao = 'executando' | 'concluida' | 'interrompida' | 'erro';

export interface Execucao {
  id: number;
  cenarioId: number;
  nome: string;
  alvoUrl: string;
  cenario: CenarioConfig;
  opcoes: OpcoesExecucao;
  estado: EstadoExecucao;
  iniciadoEm: string;
  finalizadoEm: string | null;
  duracaoRealMs: number | null;
  totalPrevisto: number;
  programadas: number;
  resumo: Resumo | null;
  serie: SegundoSerie[] | null;
}

export type ItemHistorico = Omit<Execucao, 'serie' | 'cenario'> & { perfis: TipoPerfil[] };

export interface EstadoDemo {
  recebidas: number;
  fila: {
    atendidas: number;
    rejeitadas: number;
    emProcessamento: number;
    aguardando: number;
    maiorFila: number;
    abandonadas: number;
  };
  config: { atrasoPadraoMs: number; fila: { trabalhadores: number; tempoProcessamentoMs: number; capacidade: number } };
}

export interface Instantaneo {
  id: number;
  estado: 'aguardando' | 'executando' | 'concluida' | 'interrompida';
  decorridoMs: number;
  duracaoMs: number;
  emAndamento: number;
  programadasAteAgora: number;
  resumo: Resumo;
  serie: SegundoSerie[];
  demo: EstadoDemo | null;
}

/** Rascunho editável na tela de configuração. */
export interface Rascunho {
  nome: string;
  url: string;
  cenario: CenarioConfig;
  opcoes: OpcoesExecucao;
  autenticacao?: AutenticacaoAlvo;
}
