/**
 * Login na API alvo, para testar rotas que exigem autenticação.
 *
 * O login acontece **uma vez, antes do teste**: o servidor envia usuário e
 * senha para a URL de login, lê o token da resposta e o executor passa a
 * enviá-lo em todas as requisições (`Authorization: Bearer <token>`).
 * Assim o teste mede a rota escolhida, e não o login.
 *
 * A senha só existe na memória durante o login: não vai para o banco, para o
 * histórico nem para o CSV.
 */

export interface ConfigLoginAlvo {
  /** URL que recebe o POST de login (ex.: http://localhost:5100/api/auth/hybrid-login). */
  url: string;
  usuario: string;
  senha: string;
  /** Nome do campo do usuário no corpo JSON. */
  campoUsuario: string;
  /** Nome do campo da senha no corpo JSON. */
  campoSenha: string;
  /** Caminho do token na resposta, com pontos para campos aninhados (ex.: data.token). */
  caminhoToken: string;
  /** Cabeçalhos extras enviados só no POST de login (ex.: X-PlayTCG-Client). */
  cabecalhos?: Record<string, string>;
}

/** O que fica salvo no histórico: tudo, menos a senha e cabeçalhos com cara de credencial. */
export type LoginAlvoSalvo = Omit<ConfigLoginAlvo, 'senha'>;

const CABECALHO_SENSIVEL = /authorization|cookie|key|token|secret|senha|password/i;
const NOME_CABECALHO = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;
const CABECALHOS_PROIBIDOS = new Set(['host', 'content-length', 'content-type', 'connection', 'transfer-encoding']);

export function paraSalvar({ senha: _senha, cabecalhos, ...resto }: ConfigLoginAlvo): LoginAlvoSalvo {
  const seguros = Object.fromEntries(Object.entries(cabecalhos ?? {}).filter(([nome]) => !CABECALHO_SENSIVEL.test(nome)));
  return Object.keys(seguros).length ? { ...resto, cabecalhos: seguros } : resto;
}

export interface ResultadoLoginAlvo {
  token: string;
  /** De onde o token foi lido na resposta. */
  caminhoUsado: string;
  /** Validade informada pela API ou lida do próprio JWT, quando houver. */
  expiraEm: string | null;
  /** Papéis (roles) informados pela API ou presentes no JWT, quando houver. */
  papeis: string[];
  statusHttp: number;
  duracaoMs: number;
}

export class ErroLoginAlvo extends Error {}

export const PADROES_LOGIN = {
  campoUsuario: 'email',
  campoSenha: 'password',
  caminhoToken: 'accessToken',
} as const;

/** Caminhos tentados quando o informado não existe na resposta. */
const CAMINHOS_COMUNS = ['accessToken', 'access_token', 'token', 'jwt', 'idToken', 'data.accessToken', 'data.token', 'session.access_token'];

function lerCaminho(objeto: unknown, caminho: string): unknown {
  let atual: unknown = objeto;
  for (const parte of caminho.split('.')) {
    if (atual === null || typeof atual !== 'object') return undefined;
    atual = (atual as Record<string, unknown>)[parte];
  }
  return atual;
}

/** Lê a carga de um JWT sem validar a assinatura (só para mostrar validade e papéis). */
export function lerCargaJwt(token: string): Record<string, unknown> | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  try {
    const carga = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
    return carga && typeof carga === 'object' ? (carga as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function mensagemDeErro(corpo: unknown): string | null {
  if (!corpo || typeof corpo !== 'object') return typeof corpo === 'string' && corpo.trim() ? corpo.trim().slice(0, 300) : null;
  const c = corpo as Record<string, unknown>;
  for (const chave of ['errorMessage', 'error_description', 'error', 'erro', 'message', 'mensagem', 'msg', 'title', 'detail']) {
    if (typeof c[chave] === 'string' && (c[chave] as string).trim()) return (c[chave] as string).trim().slice(0, 300);
  }
  if (Array.isArray(c.erros) && c.erros.length) return c.erros.map(String).join(' ').slice(0, 300);
  return null;
}

function papeisDe(corpo: unknown, carga: Record<string, unknown> | null): string[] {
  const candidatos = [lerCaminho(corpo, 'roles'), lerCaminho(corpo, 'user.roles'), carga?.role, carga?.roles];
  const papeis = new Set<string>();
  for (const c of candidatos) {
    if (typeof c === 'string' && c) papeis.add(c);
    if (Array.isArray(c)) c.filter((x) => typeof x === 'string' && x).forEach((x) => papeis.add(x as string));
  }
  return [...papeis];
}

function expiracaoDe(corpo: unknown, carga: Record<string, unknown> | null): string | null {
  for (const caminho of ['expiresAt', 'expires_at', 'expiration']) {
    const v = lerCaminho(corpo, caminho);
    if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return new Date(v).toISOString();
    // expires_at do Supabase/GoTrue vem em segundos desde 1970.
    if (typeof v === 'number' && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  }
  if (typeof carga?.exp === 'number') return new Date(carga.exp * 1000).toISOString();
  return null;
}

/** Confere os campos; devolve a lista de problemas (vazia quando está tudo certo). */
export function validarConfigLogin(c: Partial<ConfigLoginAlvo> | undefined): string[] {
  const erros: string[] = [];
  if (!c || typeof c !== 'object') return ['Informe os dados de login.'];
  if (typeof c.usuario !== 'string' || !c.usuario.trim()) erros.push('Informe o usuário (ou e-mail) do login.');
  if (typeof c.senha !== 'string' || !c.senha) erros.push('Informe a senha do login.');
  if (c.cabecalhos !== undefined) {
    if (!c.cabecalhos || typeof c.cabecalhos !== 'object' || Array.isArray(c.cabecalhos)) {
      erros.push('Os cabeçalhos extras do login são inválidos.');
    } else {
      const lista = Object.entries(c.cabecalhos);
      if (lista.length > 10) erros.push('Use no máximo 10 cabeçalhos extras no login.');
      for (const [nome, valor] of lista) {
        if (!NOME_CABECALHO.test(nome) || CABECALHOS_PROIBIDOS.has(nome.toLowerCase())) erros.push(`Cabeçalho de login inválido: ${nome}`);
        else if (typeof valor !== 'string' || /[\r\n]/.test(valor) || valor.length > 500) erros.push(`Valor inválido no cabeçalho ${nome}.`);
      }
    }
  }
  for (const [campo, rotulo] of [
    ['campoUsuario', 'campo do usuário'],
    ['campoSenha', 'campo da senha'],
    ['caminhoToken', 'caminho do token'],
  ] as const) {
    const v = c[campo];
    if (v !== undefined && (typeof v !== 'string' || !/^[A-Za-z0-9_.$-]{1,80}$/.test(v))) erros.push(`O ${rotulo} tem caracteres inválidos.`);
  }
  return erros;
}

export function normalizarConfigLogin(c: Partial<ConfigLoginAlvo>, url: string): ConfigLoginAlvo {
  return {
    url,
    usuario: String(c.usuario).trim(),
    senha: String(c.senha),
    campoUsuario: c.campoUsuario?.trim() || PADROES_LOGIN.campoUsuario,
    campoSenha: c.campoSenha?.trim() || PADROES_LOGIN.campoSenha,
    caminhoToken: c.caminhoToken?.trim() || PADROES_LOGIN.caminhoToken,
    cabecalhos: c.cabecalhos && Object.keys(c.cabecalhos).length ? { ...c.cabecalhos } : undefined,
  };
}

export async function autenticarNoAlvo(config: ConfigLoginAlvo, timeoutMs = 15_000): Promise<ResultadoLoginAlvo> {
  const inicio = performance.now();
  let res: Response;
  try {
    res = await fetch(config.url, {
      method: 'POST',
      headers: { 'User-Agent': 'CargaLab/0.1', ...config.cabecalhos, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ [config.campoUsuario]: config.usuario, [config.campoSenha]: config.senha }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (erro) {
    const causa = (erro as Error & { cause?: { code?: string; message?: string } }).cause;
    const detalhe = causa?.code ?? causa?.message ?? (erro as Error).message;
    if ((erro as Error).name === 'TimeoutError') throw new ErroLoginAlvo(`O login não respondeu em ${timeoutMs / 1000} s.`);
    if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(detalhe ?? '')) {
      throw new ErroLoginAlvo(
        `O certificado HTTPS de ${new URL(config.url).host} não é confiável para o Node.js (${detalhe}). Em desenvolvimento, use o endereço http:// da API.`,
      );
    }
    throw new ErroLoginAlvo(`Não foi possível conectar em ${config.url} (${detalhe}).`);
  }

  const texto = await res.text();
  let corpo: unknown = texto;
  try {
    corpo = texto ? JSON.parse(texto) : {};
  } catch {
    /* resposta não é JSON */
  }

  if (!res.ok) {
    const msg = mensagemDeErro(corpo);
    throw new ErroLoginAlvo(`O login respondeu ${res.status}${msg ? `: ${msg}` : '.'}`);
  }
  if (corpo && typeof corpo === 'object' && (corpo as Record<string, unknown>).isSuccess === false) {
    throw new ErroLoginAlvo(`O login foi recusado: ${mensagemDeErro(corpo) ?? 'sem motivo informado'}.`);
  }

  let caminhoUsado = config.caminhoToken;
  let token = lerCaminho(corpo, caminhoUsado);
  if (typeof token !== 'string' || !token) {
    const achado = CAMINHOS_COMUNS.find((c) => {
      const v = lerCaminho(corpo, c);
      return typeof v === 'string' && v.length > 0;
    });
    if (!achado) {
      const campos = corpo && typeof corpo === 'object' ? Object.keys(corpo).slice(0, 15).join(', ') : 'nenhum (não é JSON)';
      throw new ErroLoginAlvo(`O login deu certo (${res.status}), mas não encontrei o token em "${config.caminhoToken}". Campos da resposta: ${campos}.`);
    }
    caminhoUsado = achado;
    token = lerCaminho(corpo, achado);
  }

  const tokenTexto = String(token).replace(/^Bearer\s+/i, '');
  const carga = lerCargaJwt(tokenTexto);
  return {
    token: tokenTexto,
    caminhoUsado,
    expiraEm: expiracaoDe(corpo, carga),
    papeis: papeisDe(corpo, carga),
    statusHttp: res.status,
    duracaoMs: performance.now() - inicio,
  };
}

/** Para mostrar na tela sem expor o token inteiro. */
export function mascararToken(token: string): string {
  return token.length <= 16 ? '•'.repeat(token.length) : `${token.slice(0, 10)}…${token.slice(-6)}`;
}
