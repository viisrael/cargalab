import { useEffect, useState } from 'react';
import { obterPerfil } from '@cargalab/matematica';
import { api, ErroApi } from '../api';
import { fmt, fmtData, fmtMs, fmtPct, ROTULO_ESTADO } from '../formatos';
import type { ItemHistorico } from '../tipos';

export function TelaHistorico({ abrir }: { abrir: (id: number) => void }) {
  const [itens, setItens] = useState<ItemHistorico[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api.historico().then(setItens).catch((e: ErroApi) => setErro(e.message));
  }, []);

  return (
    <>
      <div className="cabecalho-tela">
        <div>
          <h1>Histórico</h1>
          <p>Execuções salvas localmente em SQLite. Clique em uma linha para ver o resultado.</p>
        </div>
      </div>
      {erro && <div className="mensagem erro">{erro}</div>}
      <div className="cartao">
        {!itens ? (
          <div className="vazio">Carregando…</div>
        ) : itens.length === 0 ? (
          <div className="vazio">Nenhuma execução ainda. Configure e inicie um teste.</div>
        ) : (
          <div className="tabela-rolagem">
            <table>
              <thead>
                <tr>
                  <th className="esq">#</th>
                  <th className="esq">Data</th>
                  <th className="esq">Cenário</th>
                  <th className="esq">Perfis</th>
                  <th className="esq">Estado</th>
                  <th>Programadas</th>
                  <th>Enviadas</th>
                  <th>Sucesso</th>
                  <th>Tempo médio</th>
                  <th>p95</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((i) => (
                  <tr
                    key={i.id}
                    className="clicavel"
                    tabIndex={0}
                    onClick={() => abrir(i.id)}
                    onKeyDown={(e) => e.key === 'Enter' && abrir(i.id)}
                  >
                    <td className="esq num">{i.id}</td>
                    <td className="esq">{fmtData(i.iniciadoEm)}</td>
                    <td className="esq" style={{ whiteSpace: 'normal', minWidth: 160 }}>
                      {i.nome}
                      <div className="obs mono">{i.alvoUrl.replace(/^https?:\/\//, '')}</div>
                    </td>
                    <td className="esq">
                      {i.perfis.map((p) => obterPerfil(p).nome).join(' → ')}
                      <div className="subtitulo">{i.perfis.map((p) => obterPerfil(p).funcao).join(' → ')}</div>
                    </td>
                    <td className="esq">
                      <span className={`status-pilula ${i.estado}`}>{ROTULO_ESTADO[i.estado]}</span>
                    </td>
                    <td className="num">{fmt(i.programadas)}</td>
                    <td className="num">{fmt(i.resumo?.enviadas)}</td>
                    <td className="num">{fmtPct(i.resumo?.taxaSucesso)}</td>
                    <td className="num">{fmtMs(i.resumo?.latenciaMediaMs)}</td>
                    <td className="num">{fmtMs(i.resumo?.latenciaP95Ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
