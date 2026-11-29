/** Exportação em CSV (separador vírgula, ponto decimal, UTF-8 com BOM para o Excel). */
import type { RegistroRequisicao } from './executor';
import type { SegundoSerie } from './resultados';

function celula(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function montar(cabecalho: string[], linhas: unknown[][]): string {
  return '﻿' + [cabecalho, ...linhas].map((l) => l.map(celula).join(',')).join('\r\n') + '\r\n';
}

export function csvRequisicoes(registros: RegistroRequisicao[]): string {
  return montar(
    ['indice', 'etapa', 'programado_ms', 'enviado_ms', 'atraso_disparo_ms', 'concluido_ms', 'latencia_ms', 'status_http', 'desfecho', 'motivo'],
    registros.map((r) => [
      r.indice,
      r.etapa + 1,
      r.programadoMs,
      r.enviadoMs,
      r.enviadoMs === null ? null : r.enviadoMs - r.programadoMs,
      r.concluidoMs,
      r.latenciaMs,
      r.statusHttp,
      r.desfecho,
      r.motivo,
    ]),
  );
}

export function csvSerie(serie: SegundoSerie[], taxaProgramada: (t: number) => number): string {
  return montar(
    [
      'segundo', 'taxa_programada_media', 'programadas', 'enviadas', 'nao_enviadas', 'nao_iniciadas', 'sucessos',
      'falhas_http', 'erros_conexao', 'timeouts', 'canceladas', 'concluidas', 'latencia_media_ms', 'latencia_p95_ms',
      'pico_em_andamento',
    ],
    serie.map((s) => [
      s.segundo,
      taxaProgramada(s.segundo),
      s.programadas,
      s.enviadas,
      s.naoEnviadas,
      s.naoIniciadas,
      s.sucessos,
      s.falhasHttp,
      s.errosConexao,
      s.timeouts,
      s.canceladas,
      s.concluidas,
      s.latenciaMediaMs,
      s.latenciaP95Ms,
      s.picoEmAndamento,
    ]),
  );
}
