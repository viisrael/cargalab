/**
 * Executor de testes por taxa de chegada (modelo "aberto").
 *
 * Cada requisição tem um instante programado tⱼ, obtido de N(tⱼ) = j.
 * O laço segue o relógio: quando chega a hora de tⱼ, a requisição é
 * disparada, sem esperar que as anteriores terminem. Se o gerador não
 * consegue iniciá-la (limite de requisições simultâneas ou atraso do
 * próprio laço), ela é registrada como "não enviada" — uma limitação do
 * gerador, não da API.
 */
import { EventEmitter } from 'node:events';
import { gerarAgenda, LIMITES_PADRAO, type Agenda, type CenarioConfig, type Limites } from '@cargalab/matematica';

export type Desfecho =
  | 'sucesso'
  | 'falha_http'
  | 'erro_conexao'
  | 'timeout'
  | 'cancelada'
  | 'nao_enviada'
  | 'nao_iniciada'
  | 'pendente'
  | 'em_andamento';

export type MotivoNaoEnviada = 'limite_concorrencia' | 'atraso_gerador';

export interface RegistroRequisicao {
  indice: number;
  etapa: number;
  /** Instante programado, em ms desde o início do teste. */
  programadoMs: number;
  enviadoMs: number | null;
  concluidoMs: number | null;
  /** Do envio até o fim da resposta (ou até o erro). */
  latenciaMs: number | null;
  statusHttp: number | null;
  desfecho: Desfecho;
  motivo: string | null;
}

export interface OpcoesExecucao {
  url: string;
  cenario: CenarioConfig;
  /** Tempo máximo de espera por resposta completa. */
  timeoutMs: number;
  /** Máximo de requisições simultâneas em andamento. */
  maxConcorrentes: number;
  /** Atraso máximo aceito para iniciar um disparo além do horário programado. */
  toleranciaAtrasoMs: number;
  /** Cabeçalhos extras em todas as requisições (ex.: Authorization com o token do login). */
  cabecalhos?: Record<string, string>;
  limites?: Limites;
}

export type EstadoExecucao = 'aguardando' | 'executando' | 'concluida' | 'interrompida';

const MOTIVO_TIMEOUT = 'cargalab:timeout';
const MOTIVO_CANCELAMENTO = 'cargalab:cancelamento';

export class Executor extends EventEmitter {
  readonly agenda: Agenda;
  readonly registros: RegistroRequisicao[];
  estado: EstadoExecucao = 'aguardando';
  inicioEpoch = 0;
  fimMs: number | null = null;
  emAndamento = 0;
  /** Maior número de requisições simultâneas em cada segundo do teste. */
  readonly picoEmAndamentoPorSegundo: number[] = [];

  private t0 = 0;
  private proximo = 0;
  private timer: NodeJS.Timeout | null = null;
  private interrompido = false;
  private readonly controladores = new Map<number, AbortController>();
  private readonly concluida: Promise<void>;
  private resolver!: () => void;

  constructor(readonly opcoes: OpcoesExecucao) {
    super();
    this.agenda = gerarAgenda(opcoes.cenario, opcoes.limites ?? LIMITES_PADRAO);
    this.registros = this.agenda.instantes.map((t, indice) => ({
      indice,
      etapa: this.agenda.etapas[indice],
      programadoMs: t * 1000,
      enviadoMs: null,
      concluidoMs: null,
      latenciaMs: null,
      statusHttp: null,
      desfecho: 'pendente',
      motivo: null,
    }));
    this.concluida = new Promise((r) => (this.resolver = r));
  }

  /** Milissegundos desde o início do teste. */
  agoraMs(): number {
    return this.estado === 'aguardando' ? 0 : performance.now() - this.t0;
  }

  get duracaoProgramadaMs(): number {
    return this.agenda.duracaoTotal * 1000;
  }

  iniciar(): Promise<void> {
    if (this.estado !== 'aguardando') throw new Error('O teste já foi iniciado.');
    this.estado = 'executando';
    this.t0 = performance.now();
    this.inicioEpoch = Date.now();
    this.emit('inicio');
    this.laco();
    return this.concluida;
  }

  /** Interrompe o teste: cancela as requisições em andamento e as que ainda não chegaram ao horário. */
  interromper(): void {
    if (this.estado !== 'executando' || this.interrompido) return;
    this.interrompido = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (let j = this.proximo; j < this.registros.length; j++) {
      this.registros[j].desfecho = 'nao_iniciada';
      this.registros[j].motivo = 'interrupcao';
    }
    this.proximo = this.registros.length;
    for (const c of this.controladores.values()) c.abort(MOTIVO_CANCELAMENTO);
    this.verificarFim();
  }

  aguardar(): Promise<void> {
    return this.concluida;
  }

  private marcarPico() {
    const s = Math.max(0, Math.floor(this.agoraMs() / 1000));
    this.picoEmAndamentoPorSegundo[s] = Math.max(this.picoEmAndamentoPorSegundo[s] ?? 0, this.emAndamento);
  }

  private laco = () => {
    this.timer = null;
    if (this.interrompido) return;
    const { toleranciaAtrasoMs, maxConcorrentes } = this.opcoes;
    const agora = this.agoraMs();

    while (this.proximo < this.registros.length && this.registros[this.proximo].programadoMs <= agora) {
      const reg = this.registros[this.proximo++];
      if (agora - reg.programadoMs > toleranciaAtrasoMs) {
        this.naoEnviar(reg, 'atraso_gerador');
      } else if (this.emAndamento >= maxConcorrentes) {
        this.naoEnviar(reg, 'limite_concorrencia');
      } else {
        this.disparar(reg);
      }
    }

    if (this.proximo >= this.registros.length) {
      this.verificarFim();
      return;
    }
    const espera = this.registros[this.proximo].programadoMs - this.agoraMs();
    this.timer = setTimeout(this.laco, Math.max(0, Math.min(espera, 50)));
  };

  private naoEnviar(reg: RegistroRequisicao, motivo: MotivoNaoEnviada) {
    reg.desfecho = 'nao_enviada';
    reg.motivo = motivo;
  }

  private disparar(reg: RegistroRequisicao) {
    const controlador = new AbortController();
    this.controladores.set(reg.indice, controlador);
    const limite = setTimeout(() => controlador.abort(MOTIVO_TIMEOUT), this.opcoes.timeoutMs);
    reg.enviadoMs = this.agoraMs();
    reg.desfecho = 'em_andamento';
    this.emAndamento++;
    this.marcarPico();

    fetch(this.opcoes.url, {
      signal: controlador.signal,
      headers: { ...this.opcoes.cabecalhos, 'User-Agent': 'CargaLab/0.1', 'X-CargaLab-Indice': String(reg.indice) },
    })
      .then(async (res) => {
        // Consumir o corpo: a resposta só está completa quando chega o último byte.
        await res.arrayBuffer();
        reg.statusHttp = res.status;
        reg.desfecho = res.status >= 200 && res.status < 400 ? 'sucesso' : 'falha_http';
      })
      .catch((erro: unknown) => {
        const motivo = controlador.signal.reason;
        if (motivo === MOTIVO_TIMEOUT) {
          reg.desfecho = 'timeout';
          reg.motivo = `sem resposta completa em ${this.opcoes.timeoutMs} ms`;
        } else if (motivo === MOTIVO_CANCELAMENTO) {
          reg.desfecho = 'cancelada';
          reg.motivo = 'interrupcao';
        } else {
          reg.desfecho = 'erro_conexao';
          reg.motivo = descreverErro(erro);
        }
      })
      .finally(() => {
        clearTimeout(limite);
        reg.concluidoMs = this.agoraMs();
        reg.latenciaMs = reg.concluidoMs - (reg.enviadoMs ?? reg.concluidoMs);
        this.controladores.delete(reg.indice);
        this.emAndamento--;
        this.marcarPico();
        this.verificarFim();
      });
  }

  private verificarFim() {
    if (this.estado !== 'executando') return;
    if (this.proximo < this.registros.length || this.emAndamento > 0) return;
    this.estado = this.interrompido ? 'interrompida' : 'concluida';
    this.fimMs = this.agoraMs();
    this.emit('fim', this.estado);
    this.resolver();
  }
}

function descreverErro(erro: unknown): string {
  if (erro instanceof Error) {
    const causa = (erro as Error & { cause?: { code?: string; message?: string } }).cause;
    if (causa?.code) return causa.code;
    if (causa?.message) return causa.message;
    return erro.message;
  }
  return String(erro);
}
