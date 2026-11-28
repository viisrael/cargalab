/** Estatísticas das medições de tempo de resposta. */

export function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return valores.reduce((s, v) => s + v, 0) / valores.length;
}

/**
 * Percentil pelo método do posto mais próximo: o menor valor v tal que
 * pelo menos p% das medições são ≤ v. Para p = 95, é o p95.
 */
export function percentil(valores: number[], p: number): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const posto = Math.ceil((p / 100) * ordenados.length);
  return ordenados[Math.min(Math.max(posto, 1), ordenados.length) - 1];
}
