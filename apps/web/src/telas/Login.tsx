import { useState, type FormEvent } from 'react';
import { api, ErroApi } from '../api';

export function TelaLogin({ aoEntrar }: { aoEntrar: () => void }) {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await api.entrar(usuario, senha);
      aoEntrar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível entrar.');
      setSenha('');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="login-pagina">
      <form className="cartao login-cartao" onSubmit={enviar}>
        <div className="marca" style={{ marginBottom: 4 }}>
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="var(--acento)" />
            <path d="M6 24 C 12 24, 14 8, 26 8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
          </svg>
          <div>
            <strong>CargaLab</strong>
            <div className="subtitulo">Testes de carga orientados por Cálculo</div>
          </div>
        </div>
        <h1 style={{ fontSize: '1.2rem' }}>Entrar</h1>
        {erro && (
          <div className="mensagem erro" role="alert">
            <span className="icone">!</span>
            <span>{erro}</span>
          </div>
        )}
        <label className="campo">
          Usuário
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoFocus required />
        </label>
        <label className="campo">
          Senha
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
        </label>
        <button className="botao primario grande" disabled={enviando || !usuario || !senha}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
