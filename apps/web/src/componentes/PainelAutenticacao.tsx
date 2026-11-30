import { useState } from 'react';
import { api, ErroApi, escreverCabecalhos } from '../api';
import { fmtMs } from '../formatos';
import type { AutenticacaoAlvo, LoginSugerido, ResultadoLoginAlvo } from '../tipos';

export const AUTENTICACAO_VAZIA: AutenticacaoAlvo = {
  ativa: false,
  url: '',
  usuario: '',
  senha: '',
  campoUsuario: 'email',
  campoSenha: 'password',
  caminhoToken: 'accessToken',
  cabecalhos: '',
};

/** Liga a autenticação com os campos sugeridos pela rota, sem apagar usuário e senha já digitados. */
export function aplicarLoginSugerido(atual: AutenticacaoAlvo | undefined, login: LoginSugerido): AutenticacaoAlvo {
  const base = atual ?? AUTENTICACAO_VAZIA;
  const mesmoLogin = base.url === login.url;
  return {
    ativa: true,
    url: login.url,
    campoUsuario: login.campoUsuario,
    campoSenha: login.campoSenha,
    caminhoToken: login.caminhoToken,
    cabecalhos: escreverCabecalhos(login.cabecalhos),
    usuario: mesmoLogin && base.usuario ? base.usuario : (login.usuarioExemplo ?? (mesmoLogin ? base.usuario : '')),
    senha: mesmoLogin ? base.senha : '',
  };
}

/** Motivo para não iniciar o teste ainda (ou null quando está tudo preenchido). */
export function pendenciaLogin(a: AutenticacaoAlvo | undefined): string | null {
  if (!a?.ativa) return null;
  if (!a.url.trim()) return 'Informe a URL de login.';
  if (!a.usuario.trim()) return 'Informe o usuário do login.';
  if (!a.senha) return 'Informe a senha do login (ela não fica salva).';
  return null;
}

interface Props {
  valor: AutenticacaoAlvo | undefined;
  alterar: (a: AutenticacaoAlvo) => void;
  permitirExterno: boolean;
}

export function PainelAutenticacao({ valor, alterar, permitirExterno }: Props) {
  const a = valor ?? AUTENTICACAO_VAZIA;
  const [testando, setTestando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoLoginAlvo | null>(null);
  const [erro, setErro] = useState<string[] | null>(null);

  const mudar = (parcial: Partial<AutenticacaoAlvo>) => {
    setResultado(null);
    setErro(null);
    alterar({ ...a, ...parcial });
  };

  const testar = async () => {
    setTestando(true);
    setResultado(null);
    setErro(null);
    try {
      setResultado(await api.testarLogin(a));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.erros : [(e as Error).message]);
    } finally {
      setTestando(false);
    }
  };

  const pendencia = pendenciaLogin(a);

  return (
    <div className="cartao coluna" style={{ gap: 12 }}>
      <h2>Autenticação na API alvo</h2>
      <label className="campo-check">
        <input type="checkbox" checked={a.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} />
        <span>A rota exige login (usuário e senha)</span>
      </label>

      {!a.ativa ? (
        <p className="subtitulo">Desligada: as requisições vão sem token. Rotas protegidas respondem 401.</p>
      ) : (
        <>
          <label className="campo">
            URL de login (POST)
            <input
              className="mono"
              value={a.url}
              onChange={(e) => mudar({ url: e.target.value })}
              placeholder="http://localhost:5100/api/auth/hybrid-login"
            />
            {!permitirExterno && <span className="dica">Somente endereços locais (localhost).</span>}
          </label>
          <div className="duas-colunas" style={{ gap: 10 }}>
            <label className="campo">
              Usuário ou e-mail
              <input value={a.usuario} onChange={(e) => mudar({ usuario: e.target.value })} autoComplete="off" spellCheck={false} />
            </label>
            <label className="campo">
              Senha
              <input type="password" value={a.senha} onChange={(e) => mudar({ senha: e.target.value })} autoComplete="new-password" />
            </label>
          </div>

          <details className="recolhivel">
            <summary>Formato do login</summary>
            <div className="coluna" style={{ gap: 10 }}>
              <p className="subtitulo">
                O CargaLab envia <code>{`{ "${a.campoUsuario || '…'}": usuário, "${a.campoSenha || '…'}": senha }`}</code> e lê o token em{' '}
                <code>{a.caminhoToken || '…'}</code> (use pontos para campos aninhados, como <code>data.token</code>). Se o caminho não
                existir, tenta <code>access_token</code>, <code>token</code> e outros nomes comuns.
              </p>
              <div className="linha-campos">
                <label className="campo">
                  Campo do usuário
                  <input className="mono" value={a.campoUsuario} onChange={(e) => mudar({ campoUsuario: e.target.value })} />
                </label>
                <label className="campo">
                  Campo da senha
                  <input className="mono" value={a.campoSenha} onChange={(e) => mudar({ campoSenha: e.target.value })} />
                </label>
                <label className="campo">
                  Caminho do token
                  <input className="mono" value={a.caminhoToken} onChange={(e) => mudar({ caminhoToken: e.target.value })} />
                </label>
              </div>
              <label className="campo">
                Cabeçalhos extras do login
                <textarea
                  className="mono"
                  rows={2}
                  value={a.cabecalhos ?? ''}
                  onChange={(e) => mudar({ cabecalhos: e.target.value })}
                  placeholder="Nome: valor (um por linha)"
                  spellCheck={false}
                />
                <span className="dica">
                  Vão só no POST de login. O PlayTCG pede captcha fora do localhost; o cabeçalho <code>X-PlayTCG-Client: mobile-android</code> usa a
                  dispensa do app Android.
                </span>
              </label>
            </div>
          </details>

          <div className="acoes" style={{ alignItems: 'center' }}>
            <button className="botao" disabled={testando || pendencia !== null} onClick={testar} title={pendencia ?? undefined}>
              {testando ? 'Testando…' : 'Testar login'}
            </button>
            {pendencia && <span className="subtitulo">{pendencia}</span>}
          </div>

          {resultado && (
            <div className="mensagem ok" role="status">
              <span className="icone">✓</span>
              <span>
                Login aceito ({resultado.statusHttp}, {fmtMs(resultado.duracaoMs)}). Token em <code>{resultado.caminhoToken}</code>:{' '}
                <code>{resultado.token}</code>
                {resultado.expiraEm && <> · vale até {new Date(resultado.expiraEm).toLocaleString('pt-BR')}</>}
                {resultado.papeis.length > 0 && <> · papéis: {resultado.papeis.join(', ')}</>}
              </span>
            </div>
          )}
          {erro && (
            <div className="mensagem erro" role="alert">
              <span className="icone">!</span>
              <ul>
                {erro.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="subtitulo">
            O login é feito <b>uma vez</b>, pelo servidor, logo antes do teste. O token vai em <code>Authorization: Bearer</code> em todas as
            requisições, então o teste mede a rota escolhida e não o login. A senha não é salva no histórico nem no navegador.
          </p>
        </>
      )}
    </div>
  );
}
