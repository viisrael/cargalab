const cache = new Map<number, Intl.NumberFormat>();

/** Número no padrão brasileiro com até `casas` decimais. */
export function fmt(n: number | null | undefined, casas = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  let f = cache.get(casas);
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas });
    cache.set(casas, f);
  }
  return f.format(Object.is(n, -0) ? 0 : n);
}

export function fmtMs(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return `${fmt(n, n < 10 ? 1 : 0)} ms`;
}

export function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return `${fmt(n * 100, 1)}%`;
}

export function fmtData(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
}

export const ROTULO_ESTADO: Record<string, string> = {
  executando: 'Em execução',
  concluida: 'Concluída',
  interrompida: 'Interrompida',
  erro: 'Erro',
  aguardando: 'Aguardando',
};
