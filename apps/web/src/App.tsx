import { useCallback, useEffect, useState } from 'react';
import { api, definirAoPerderSessao, type Sessao } from './api';
import { TelaCalculos } from './telas/Calculos';
import { TelaLogin } from './telas/Login';
import { EXEMPLOS, TelaConfiguracao } from './telas/Configuracao';
import { TelaExecucao } from './telas/Execucao';
import { TelaHistorico } from './telas/Historico';
import { TelaResultados } from './telas/Resultados';
import type { ConfigServidor, Rascunho } from './tipos';

type Rota =
  | { tela: 'configuracao' }
  | { tela: 'execucao'; id: number }
  | { tela: 'resultados'; id: number }
  | { tela: 'historico' }
  | { tela: 'calculos' };

function lerRota(): Rota {
  const [, tela, id] = window.location.hash.replace(/^#/, '').split('/');
  if (tela === 'execucao' && id) return { tela, id: Number(id) };
  if (tela === 'resultados' && id) return { tela, id: Number(id) };
  if (tela === 'historico') return { tela };
  if (tela === 'calculos') return { tela };
  return { tela: 'configuracao' };
}

function ir(caminho: string) {
  window.location.hash = caminho;
}

const CHAVE_RASCUNHO = 'cargalab:rascunho';

function rascunhoInicial(): Rascunho {
  try {
    const salvo = localStorage.getItem(CHAVE_RASCUNHO);
    if (salvo) return JSON.parse(salvo);
  } catch {
    /* armazenamento indisponível */
  }
  return {
    nome: EXEMPLOS[0].nome,
    url: '',
    cenario: { etapas: EXEMPLOS[0].etapas },
    opcoes: { timeoutMs: 2000, maxConcorrentes: 100, toleranciaAtrasoMs: 500 },
  };
}

/** A senha nunca vai para o localStorage. */
function semSenha(r: Rascunho): Rascunho {
  return r.autenticacao ? { ...r, autenticacao: { ...r.autenticacao, senha: '' } } : r;
}

export function App() {
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const verificar = useCallback(() => {
    api
      .sessao()
      .then((s) => {
        setErro(null);
        setSessao(s);
      })
      .catch((e: Error) => setErro(e.message));
  }, []);

  useEffect(() => {
    verificar();
    definirAoPerderSessao(() => setSessao((s) => (s ? { ...s, autenticado: false } : s)));
  }, [verificar]);

  if (erro) {
    return (
      <main>
        <div className="mensagem erro">
          <span className="icone">!</span>
          <span>{erro}</span>
        </div>
      </main>
    );
  }
  if (!sessao) return <div className="vazio">Carregando…</div>;
  if (!sessao.autenticado) return <TelaLogin aoEntrar={verificar} />;
  return (
    <Aplicacao
      sessao={sessao}
      aoSair={async () => {
        await api.sair().catch(() => undefined);
        verificar();
      }}
    />
  );
}

function Aplicacao({ sessao, aoSair }: { sessao: Sessao; aoSair: () => void }) {
  const [rota, setRota] = useState<Rota>(lerRota);
  const [config, setConfig] = useState<ConfigServidor | null>(null);
  const [erroConfig, setErroConfig] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho>(rascunhoInicial);
  const [emExecucao, setEmExecucao] = useState<number | null>(null);
  const [ultimoResultado, setUltimoResultado] = useState<number | null>(null);

  useEffect(() => {
    const aoMudar = () => setRota(lerRota());
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  useEffect(() => {
    api
      .config()
      .then((c) => {
        setConfig(c);
        setRascunho((r) => (r.url ? r : { ...r, url: c.alvos[0].url }));
      })
      .catch((e: Error) => setErroConfig(e.message));
    api
      .execucaoAtual()
      .then((a) => {
        if (a) {
          setEmExecucao(a.id);
          if (lerRota().tela === 'configuracao') ir(`/execucao/${a.id}`);
        }
      })
      .catch(() => undefined);
  }, []);

  const alterarRascunho = useCallback((r: Rascunho) => {
    setRascunho(r);
    try {
      localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(semSenha(r)));
    } catch {
      /* armazenamento indisponível */
    }
  }, []);

  useEffect(() => {
    if (rota.tela === 'resultados') setUltimoResultado(rota.id);
    window.scrollTo({ top: 0 });
  }, [rota]);

  const link = (destino: string, rotulo: string, ativo: boolean, desativado = false) => (
    <a href={`#${destino}`} className={`${ativo ? 'ativo' : ''}${desativado ? ' desativado' : ''}`} aria-current={ativo ? 'page' : undefined}>
      {rotulo}
    </a>
  );

  const idExecucao = rota.tela === 'execucao' ? rota.id : emExecucao;
  const idResultado = rota.tela === 'resultados' ? rota.id : ultimoResultado;

  return (
    <>
      <header className="topo">
        <div className="topo-interno">
          <a className="marca" href="#/">
            <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="var(--acento)" />
              <path d="M6 24 C 12 24, 14 8, 26 8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
            </svg>
            <div>
              <strong>CargaLab</strong> <span>Testes de carga orientados por Cálculo</span>
            </div>
          </a>
          <nav className="nav" aria-label="Telas">
            {link('/', '1 · Configuração', rota.tela === 'configuracao')}
            {link(`/execucao/${idExecucao ?? ''}`, '2 · Execução', rota.tela === 'execucao', !idExecucao)}
            {link(`/resultados/${idResultado ?? ''}`, '3 · Resultados', rota.tela === 'resultados', !idResultado)}
            {link('/calculos', 'Cálculos', rota.tela === 'calculos')}
            {link('/historico', 'Histórico', rota.tela === 'historico')}
          </nav>
          <div className="espaco" />
          {emExecucao && rota.tela !== 'execucao' && (
            <a className="indicador-vivo" href={`#/execucao/${emExecucao}`}>
              Teste #{emExecucao} em execução
            </a>
          )}
          {sessao.autenticacaoAtiva && (
            <button className="botao discreto" onClick={aoSair} title={`Conectado como ${sessao.usuario}`}>
              Sair ({sessao.usuario})
            </button>
          )}
        </div>
      </header>
      <main>
        {erroConfig && (
          <div className="mensagem erro" style={{ marginBottom: 16 }}>
            <span className="icone">!</span>
            <span>
              {erroConfig} Rode <code>npm run dev</code> na raiz do projeto para subir a API de demonstração, o servidor e a interface.
            </span>
          </div>
        )}
        {rota.tela === 'configuracao' && (
          <TelaConfiguracao
            config={config}
            rascunho={rascunho}
            alterar={alterarRascunho}
            aoIniciar={(id) => {
              setEmExecucao(id);
              ir(`/execucao/${id}`);
            }}
          />
        )}
        {rota.tela === 'execucao' && (
          <TelaExecucao
            key={rota.id}
            id={rota.id}
            aoTerminar={(id) => {
              setEmExecucao(null);
              ir(`/resultados/${id}`);
            }}
          />
        )}
        {rota.tela === 'resultados' && (
          <TelaResultados
            id={rota.id}
            aoRepetir={(r) => {
              alterarRascunho(r);
              ir('/');
            }}
            aoExcluir={() => {
              setUltimoResultado(null);
              ir('/historico');
            }}
          />
        )}
        {rota.tela === 'historico' && <TelaHistorico abrir={(id) => ir(`/resultados/${id}`)} />}
        {rota.tela === 'calculos' && (
          <TelaCalculos
            config={config}
            rascunho={rascunho}
            aoUsar={(cenario) => {
              alterarRascunho({ ...rascunho, cenario });
              ir('/');
            }}
          />
        )}
      </main>
    </>
  );
}
