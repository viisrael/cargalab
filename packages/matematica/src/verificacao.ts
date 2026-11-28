/**
 * Métodos numéricos usados apenas para conferir os resultados analíticos
 * obtidos pelas regras de derivação e integração.
 */

/** Regra de Simpson composta com n subintervalos (n par). */
export function simpson(f: (t: number) => number, a: number, b: number, n = 1000): number {
  if (b <= a) return 0;
  const m = n % 2 === 0 ? n : n + 1;
  const h = (b - a) / m;
  let soma = f(a) + f(b);
  for (let i = 1; i < m; i++) soma += (i % 2 === 0 ? 2 : 4) * f(a + i * h);
  return (soma * h) / 3;
}

/** Derivada por diferença central: [f(t+h) − f(t−h)] / 2h. */
export function derivadaNumerica(f: (t: number) => number, t: number, h = 1e-5): number {
  return (f(t + h) - f(t - h)) / (2 * h);
}
