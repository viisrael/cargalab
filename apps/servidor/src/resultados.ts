/**
 * Consolidação das medições: resumo geral e série por segundo.
 * Funções puras sobre os registros, usadas ao vivo e no relatório final.
 */
import { media, percentil } from '@cargalab/matematica';
import type { RegistroRequisicao } from './executor';

export interface Resumo {
  /** Quantas requisições deveriam ser iniciadas (⌊N⌋). */
  programadas: number;
  /** Quantas o gerador conseguiu iniciar. */
  enviadas: number;
  /** Perderam o horário por uma limitação do gerador. */
  naoEnviadas: number;
  naoEnviadasPorMotivo: { limite_concorrencia: number; atraso_gerador: number };
  /** Não chegaram ao horário porque o teste foi interrompido. */
  naoIniciadas: number;
  emAndamento: number;
  /** Respostas HTTP completas, 2xx e 3xx. */
  sucessos: number;
  /** Respostas HTTP completas, 4xx e 5xx. */
  falhasHttp: number;
  respostasHttp: number;
  porStatus: Record<string, number>;
  errosConexao: number;
  errosPorMotivo: Record<string, number>;
  timeouts: number;
  canceladas: number;
  /** Tempo de resposta das respostas HTTP recebidas (ms). */
  latenciaMediaMs: number | null;
  latenciaP95Ms: number | null;
  latenciaMinMs: number | null;
  latenciaMaxMs: number | null;
  /** Diferença entre o horário programado e o disparo efetivo (ms). */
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
  /** Respostas completas neste segundo (pelo instante de conclusão). */
  concluidas: number;
  latenciaMediaMs: number | null;
  latenciaP95Ms: number | null;
  picoEmAndamento: number;
  /** Maior fila observada na API de demonstração neste segundo, quando o alvo é ela. */
  filaDemo?: number | null;
}

export function calcularResumo(registros: RegistroRequisicao[]): Resumo {
  const r: Resumo = {
    programadas: registros.length,
    enviadas: 0,
    naoEnviadas: 0,
    naoEnviadasPorMotivo: { limite_concorrencia: 0, atraso_gerador: 0 },
    naoIniciadas: 0,
    emAndamento: 0,
    sucessos: 0,
    falhasHttp: 0,
    respostasHttp: 0,
    porStatus: {},
    errosConexao: 0,
    errosPorMotivo: {},
    timeouts: 0,
    canceladas: 0,
    latenciaMediaMs: null,
    latenciaP95Ms: null,
    latenciaMinMs: null,
    latenciaMaxMs: null,
    atrasoDisparoMedioMs: null,
    atrasoDisparoMaxMs: null,
    taxaSucesso: null,
  };
  const latencias: number[] = [];
  const atrasos: number[] = [];

  for (const reg of registros) {
    if (reg.enviadoMs !== null) {
      r.enviadas++;
      atrasos.push(reg.enviadoMs - reg.programadoMs);
    }
    switch (reg.desfecho) {
      case 'sucesso':
      case 'falha_http':
        if (reg.desfecho === 'sucesso') r.sucessos++;
        else r.falhasHttp++;
        r.respostasHttp++;
        r.porStatus[String(reg.statusHttp)] = (r.porStatus[String(reg.statusHttp)] ?? 0) + 1;
        if (reg.latenciaMs !== null) latencias.push(reg.latenciaMs);
        break;
      case 'erro_conexao':
        r.errosConexao++;
        r.errosPorMotivo[reg.motivo ?? 'desconhecido'] = (r.errosPorMotivo[reg.motivo ?? 'desconhecido'] ?? 0) + 1;
        break;
      case 'timeout':
        r.timeouts++;
        break;
      case 'cancelada':
        r.canceladas++;
        break;
      case 'nao_enviada':
        r.naoEnviadas++;
        if (reg.motivo === 'limite_concorrencia' || reg.motivo === 'atraso_gerador') r.naoEnviadasPorMotivo[reg.motivo]++;
        break;
      case 'nao_iniciada':
        r.naoIniciadas++;
        break;
      case 'em_andamento':
        r.emAndamento++;
        break;
      case 'pendente':
        break;
    }
  }

  r.latenciaMediaMs = media(latencias);
  r.latenciaP95Ms = percentil(latencias, 95);
  r.latenciaMinMs = latencias.length ? Math.min(...latencias) : null;
  r.latenciaMaxMs = latencias.length ? Math.max(...latencias) : null;
  r.atrasoDisparoMedioMs = media(atrasos);
  r.atrasoDisparoMaxMs = atrasos.length ? Math.max(...atrasos) : null;
  const finalizadas = r.respostasHttp + r.errosConexao + r.timeouts;
  r.taxaSucesso = finalizadas ? r.sucessos / finalizadas : null;
  return r;
}

/**
 * Série por segundo. Os desfechos são atribuídos ao segundo em que a
 * requisição foi enviada (ou programada, se não foi enviada), para que
 * se possa comparar diretamente a carga programada com o que aconteceu.
 */
export function calcularSerie(
  registros: RegistroRequisicao[],
  duracaoMs: number,
  picos: number[] = [],
  ateMs = Infinity,
): SegundoSerie[] {
  const ultimoConcluido = registros.reduce((m, r) => Math.max(m, r.concluidoMs ?? 0), 0);
  const total = Math.max(Math.ceil(Math.min(Math.max(duracaoMs, ultimoConcluido), ateMs) / 1000), 1);
  const serie: SegundoSerie[] = Array.from({ length: total }, (_, segundo) => ({
    segundo,
    programadas: 0,
    enviadas: 0,
    naoEnviadas: 0,
    naoIniciadas: 0,
    sucessos: 0,
    falhasHttp: 0,
    errosConexao: 0,
    timeouts: 0,
    canceladas: 0,
    concluidas: 0,
    latenciaMediaMs: null,
    latenciaP95Ms: null,
    picoEmAndamento: picos[segundo] ?? 0,
  }));
  const latencias: number[][] = serie.map(() => []);
  const indice = (ms: number) => Math.min(Math.max(Math.floor(ms / 1000), 0), total - 1);

  for (const reg of registros) {
    if (reg.programadoMs > ateMs) continue;
    serie[indice(reg.programadoMs)].programadas++;
    if (reg.desfecho === 'nao_enviada') serie[indice(reg.programadoMs)].naoEnviadas++;
    if (reg.desfecho === 'nao_iniciada') serie[indice(reg.programadoMs)].naoIniciadas++;
    if (reg.enviadoMs === null) continue;
    const s = serie[indice(reg.enviadoMs)];
    s.enviadas++;
    if (reg.desfecho === 'sucesso') s.sucessos++;
    if (reg.desfecho === 'falha_http') s.falhasHttp++;
    if (reg.desfecho === 'erro_conexao') s.errosConexao++;
    if (reg.desfecho === 'timeout') s.timeouts++;
    if (reg.desfecho === 'cancelada') s.canceladas++;
    if ((reg.desfecho === 'sucesso' || reg.desfecho === 'falha_http') && reg.latenciaMs !== null) {
      latencias[indice(reg.enviadoMs)].push(reg.latenciaMs);
      if (reg.concluidoMs !== null) serie[indice(reg.concluidoMs)].concluidas++;
    }
  }
  serie.forEach((s, i) => {
    s.latenciaMediaMs = media(latencias[i]);
    s.latenciaP95Ms = percentil(latencias[i], 95);
  });
  return serie;
}
