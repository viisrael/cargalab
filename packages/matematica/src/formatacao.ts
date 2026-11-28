/** Formatação de números e expressões em LaTeX no padrão brasileiro (vírgula decimal). */

export function arredondar(n: number, casas = 4): number {
  const fator = 10 ** casas;
  const v = Math.round(n * fator) / fator;
  return Object.is(v, -0) ? 0 : v;
}

/** Número em LaTeX: 0.2 → "0{,}2". */
export function num(n: number, casas = 4): string {
  if (!Number.isFinite(n)) return n > 0 ? '\\infty' : n < 0 ? '-\\infty' : '\\text{indefinido}';
  return String(arredondar(n, casas)).replace('.', '{,}');
}

/** Número em texto simples: 0.2 → "0,2". */
export function numTexto(n: number, casas = 2): string {
  if (!Number.isFinite(n)) return '—';
  return arredondar(n, casas).toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

export interface Termo {
  coef: number;
  /** Parte literal; vazio representa um termo constante. */
  corpo: string;
}

/** Monta uma soma em LaTeX omitindo termos nulos e coeficientes 1. */
export function somaTermos(termos: Termo[]): string {
  const validos = termos.filter((t) => arredondar(t.coef) !== 0);
  if (validos.length === 0) return '0';
  return validos
    .map((t, i) => {
      const negativo = t.coef < 0;
      const abs = Math.abs(t.coef);
      const texto = t.corpo === '' ? num(abs) : arredondar(abs) === 1 ? t.corpo : `${num(abs)}${t.corpo}`;
      if (i === 0) return negativo ? `-${texto}` : texto;
      return negativo ? ` - ${texto}` : ` + ${texto}`;
    })
    .join('');
}

/** Produto k·t para expoentes e argumentos: 1 → "t", -1 → "-t", 0,1 → "0{,}1t". */
export function kt(k: number): string {
  const v = arredondar(k);
  if (v === 1) return 't';
  if (v === -1) return '-t';
  return `${num(k)}t`;
}

/** Envolve números negativos entre parênteses: -2 → "(-2)". */
export function parenteses(n: number): string {
  return n < 0 ? `\\left(${num(n)}\\right)` : num(n);
}
