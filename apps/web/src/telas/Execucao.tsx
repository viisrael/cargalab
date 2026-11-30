import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { CORES_DESFECHO, GraficoDesfechos, GraficoProgramadaEnviada } from '../componentes/Graficos';
import { fmt, fmtMs } from '../formatos';
import type { Execucao, Instantaneo } from '../tipos';

export function Bloco({
  rotulo,
  valor,
  detalhe,
  cor,
  destaque,
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: ReactNode;
  cor?: string;
  destaque?: boolean;
}) {
  return (
    <div className={`bloco${destaque ? ' destaque' : ''}`}>
      <div className="rotulo">
        {cor && <i className="marcador" style={{ background: cor }} />}
        {rotulo}
      </div>
      <div className="valor">{valor}</div>
      {detalhe && <div className="detalhe">{detalhe}</div>}
    </div>
  );
}

export function TelaExecucao({ id, aoTerminar }: { id: number; aoTerminar: (id: number) => void }) {
  const [exec, setExec] = useState<Execucao | null>(null);
  const [snap, setSnap] = useState<Instantaneo | null>(null);
  const [parando, setParando] = useState(false);
  const [conexaoPerdida, setConexaoPerdida] = useState(false);
  const terminar = useRef(aoTerminar);
  terminar.current = aoTerminar;

  useEffect(() => {
    api.execucao(id).then(setExec).catch(() => undefined);
    const fonte = new EventSource(api.urlEventos(id));
    fonte.addEventListener('progresso', (e) => {
      setConexaoPerdida(false);
      setSnap(JSON.parse((e as MessageEvent).data));
    });
    fonte.addEventListener('fim', () => {
      fonte.close();
      setTimeout(() => terminar.current(id), 400);
    });
    fonte.onerror = () => setConexaoPerdida(true);
    return () => fonte.close();
  }, [id]);

  const r = snap?.resumo;
  const progresso = snap ? Math.min(snap.decorridoMs / Math.max(snap.duracaoMs, 1), 1) : 0;
  const aguardandoRespostas = snap && snap.decorridoMs >= snap.duracaoMs && snap.emAndamento > 0;

  return (
    <>
      <div className="cabecalho-tela">
        <div>
          <h1>Execução #{id}</h1>
          <p>
            {exec?.nome ?? '…'} · <code>{exec?.alvoUrl ?? ''}</code>
          </p>
        </div>
        <div className="acoes">
          <span className="indicador-vivo">{parando ? 'Interrompendo…' : aguardandoRespostas ? 'Aguardando respostas' : 'Ao vivo'}</span>
          <button
            className="botao perigo"
            disabled={parando || !snap || snap.estado !== 'executando'}
            onClick={async () => {
              setParando(true);
              await api.parar(id).catch(() => undefined);
            }}
          >
            ■ Interromper teste
          </button>
        </div>
      </div>

      {conexaoPerdida && (
        <div className="mensagem aviso" style={{ marginBottom: 12 }}>
          <span className="icone">!</span>
          <span>Conexão com o servidor interrompida; tentando reconectar…</span>
        </div>
      )}

      <div className="cartao" style={{ marginBottom: 16 }}>
        <div className="cartao-titulo" style={{ marginBottom: 8 }}>
          <span className="num">
            <b>{fmt((snap?.decorridoMs ?? 0) / 1000, 1)} s</b> de {fmt((snap?.duracaoMs ?? 0) / 1000, 1)} s
          </span>
          <span className="subtitulo num">
            {fmt(snap?.programadasAteAgora ?? 0)} de {fmt(r?.programadas ?? exec?.programadas ?? 0)} disparos já deveriam ter saído
          </span>
        </div>
        <div className="barra-progresso" role="progressbar" aria-valuenow={Math.round(progresso * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${progresso * 100}%` }} />
        </div>
      </div>

      <div className="blocos" style={{ marginBottom: 16 }}>
        <Bloco rotulo="Programadas (até agora)" valor={fmt(snap?.programadasAteAgora ?? 0)} detalhe={`de ${fmt(r?.programadas ?? 0)} no total`} cor="var(--serie-1)" />
        <Bloco rotulo="Enviadas" valor={fmt(r?.enviadas ?? 0)} cor="var(--serie-2)" />
        <Bloco rotulo="Em andamento" valor={fmt(snap?.emAndamento ?? 0)} detalhe={`limite: ${exec?.opcoes.maxConcorrentes ?? '—'}`} />
        <Bloco rotulo="Sucessos" valor={fmt(r?.sucessos ?? 0)} cor={CORES_DESFECHO.sucessos} />
        <Bloco rotulo="Falhas HTTP" valor={fmt(r?.falhasHttp ?? 0)} cor={CORES_DESFECHO.falhasHttp} />
        <Bloco rotulo="Timeouts" valor={fmt(r?.timeouts ?? 0)} cor={CORES_DESFECHO.timeouts} />
        <Bloco rotulo="Erros de conexão" valor={fmt(r?.errosConexao ?? 0)} cor={CORES_DESFECHO.errosConexao} />
        <Bloco rotulo="Não enviadas" valor={fmt(r?.naoEnviadas ?? 0)} detalhe="limitação do gerador" cor={CORES_DESFECHO.naoEnviadas} />
        <Bloco rotulo="Tempo médio" valor={fmtMs(r?.latenciaMediaMs)} detalhe={`p95: ${fmtMs(r?.latenciaP95Ms)}`} />
      </div>

      {snap?.demo && exec?.alvoUrl.includes('/produtos/fila') && (
        <div className="cartao" style={{ marginBottom: 16 }}>
          <div className="cartao-titulo">
            <h2>API de demonstração — fila</h2>
            <span className="subtitulo">
              {snap.demo.config.fila.trabalhadores} trabalhadores × {snap.demo.config.fila.tempoProcessamentoMs} ms · capacidade da fila{' '}
              {snap.demo.config.fila.capacidade}
            </span>
          </div>
          <div className="blocos">
            <Bloco rotulo="Processando agora" valor={fmt(snap.demo.fila.emProcessamento)} />
            <Bloco rotulo="Aguardando na fila" valor={fmt(snap.demo.fila.aguardando)} detalhe={`maior fila: ${fmt(snap.demo.fila.maiorFila)}`} />
            <Bloco rotulo="Atendidas" valor={fmt(snap.demo.fila.atendidas)} />
            <Bloco rotulo="Rejeitadas (503)" valor={fmt(snap.demo.fila.rejeitadas)} />
          </div>
        </div>
      )}

      <div className="duas-colunas">
        <div className="cartao">{snap ? <GraficoProgramadaEnviada serie={snap.serie} /> : <div className="vazio">Conectando…</div>}</div>
        <div className="cartao">{snap ? <GraficoDesfechos serie={snap.serie} /> : <div className="vazio">Conectando…</div>}</div>
      </div>
    </>
  );
}
