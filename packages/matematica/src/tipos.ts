/** Tipos do motor matemático do CargaLab. */

export type TipoPerfil =
  | 'constante'
  | 'afim'
  | 'quadratica'
  | 'exponencial'
  | 'trigonometrica'
  | 'composto';

export type Parametros = Record<string, number>;

/** Regras de derivação implementadas. */
export type RegraDerivada = 'constante' | 'potencia' | 'soma' | 'produto' | 'cadeia';

/** Regras de integração implementadas. */
export type RegraIntegral =
  | 'constante'
  | 'potencia'
  | 'soma'
  | 'exponencial'
  | 'trigonometrica'
  | 'partes';

export interface PassoCalculo {
  /** Expressão em LaTeX mostrada nesta etapa do desenvolvimento. */
  latex: string;
  /** Explicação em texto simples. */
  explicacao: string;
  /** Regra aplicada neste passo, quando houver. */
  regra?: RegraDerivada | RegraIntegral;
}

export interface CalculoSimbolico<R extends string> {
  /** Resultado final em LaTeX (lado direito de r'(t) = … ou R(t) = …). */
  resultado: string;
  /** Regras utilizadas, sem repetição, na ordem em que aparecem. */
  regras: R[];
  passos: PassoCalculo[];
}

export interface DefinicaoParametro {
  chave: string;
  simbolo: string;
  rotulo: string;
  unidade: string;
  padrao: number;
  passo: number;
  descricao: string;
}

export interface DefinicaoPerfil {
  tipo: TipoPerfil;
  /** Nome do padrão de acessos, ex.: "Crescimento gradual". */
  nome: string;
  descricao: string;
  /** Função estudada em Cálculo que modela este perfil, ex.: "Função afim (1º grau)". */
  funcao: string;
  /** Forma geral em LaTeX, ex.: r(t) = a + bt. */
  formaGeral: string;
  /** Derivada na forma geral, em LaTeX (lado direito de r'(t) = …). */
  derivadaGeral: string;
  /** Primitiva na forma geral, em LaTeX (lado direito de R(t) = …, sem a constante C). */
  primitivaGeral: string;
  /** Regras de derivação e de integração que o perfil exercita. */
  regrasDerivada: RegraDerivada[];
  regrasIntegral: RegraIntegral[];
  parametros: DefinicaoParametro[];
  /** Duração padrão sugerida, em segundos. */
  duracaoPadrao: number;

  classificar(p: Parametros): string;
  /** Erros estruturais nos parâmetros (independentes do intervalo). */
  validar(p: Parametros): string[];

  taxa(p: Parametros, t: number): number;
  derivada(p: Parametros, t: number): number;
  /** Uma primitiva F com F' = r (sem a constante C). */
  primitiva(p: Parametros, t: number): number;
  /** Pontos em (0, T) onde r'(t) = 0. Usados para achar a imagem. */
  pontosCriticos(p: Parametros, duracao: number): number[];

  latexTaxa(p: Parametros): string;
  /** Primitiva em LaTeX sem a constante C. */
  latexPrimitiva(p: Parametros): string;
  calcularDerivada(p: Parametros): CalculoSimbolico<RegraDerivada>;
  calcularPrimitiva(p: Parametros): CalculoSimbolico<RegraIntegral>;
}

export interface EtapaConfig {
  perfil: TipoPerfil;
  parametros: Parametros;
  /** Duração da etapa em segundos. */
  duracao: number;
}

export interface CenarioConfig {
  etapas: EtapaConfig[];
}

export interface Limites {
  duracaoMaxima: number;
  taxaMaxima: number;
  requisicoesMaximas: number;
  etapasMaximas: number;
}
