/** Editor de uma etapa do cenário: perfil (função), parâmetros e duração. */
import { useEffect, useState, type ReactNode } from 'react';
import { LISTA_PERFIS, obterPerfil, parametrosPadrao, type EtapaConfig, type TipoPerfil } from '@cargalab/matematica';
import { Formula } from './Formula';
import { Miniatura } from './Graficos';

export const etapaPadrao = (perfil: TipoPerfil): EtapaConfig => ({
  perfil,
  parametros: parametrosPadrao(perfil),
  duracao: obterPerfil(perfil).duracaoPadrao,
});

export function CampoNumero(props: {
  rotulo: ReactNode;
  valor: number;
  passo?: number;
  dica?: string;
  invalido?: boolean;
  aoMudar: (v: number) => void;
}) {
  const [texto, setTexto] = useState(Number.isFinite(props.valor) ? String(props.valor) : '');
  useEffect(() => {
    const atual = Number(texto.replace(',', '.'));
    if (atual !== props.valor && !(Number.isNaN(atual) && Number.isNaN(props.valor))) {
      setTexto(Number.isFinite(props.valor) ? String(props.valor) : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.valor]);
  return (
    <label className="campo param">
      <span>{props.rotulo}</span>
      <input
        inputMode="decimal"
        value={texto}
        aria-invalid={props.invalido || texto.trim() === '' || Number.isNaN(Number(texto.replace(',', '.')))}
        onChange={(e) => {
          setTexto(e.target.value);
          const v = e.target.value.trim() === '' ? NaN : Number(e.target.value.replace(',', '.'));
          props.aoMudar(v);
        }}
      />
      {props.dica && <span className="dica">{props.dica}</span>}
    </label>
  );
}

export function EditorEtapa({
  etapa,
  indice,
  total,
  aoMudar,
  aoRemover,
}: {
  etapa: EtapaConfig;
  indice: number;
  total: number;
  aoMudar: (e: EtapaConfig) => void;
  aoRemover?: () => void;
}) {
  const def = obterPerfil(etapa.perfil);
  return (
    <div className="etapa">
      <div className="etapa-topo">
        <h3>{total > 1 ? `Etapa ${indice + 1}` : 'Padrão de acessos'}</h3>
        {aoRemover && (
          <button className="botao discreto" onClick={aoRemover}>
            Remover etapa
          </button>
        )}
      </div>
      <div className="perfis" role="group" aria-label="Perfil de carga">
        {LISTA_PERFIS.map((p) => (
          <button
            key={p.tipo}
            type="button"
            className="perfil-opcao"
            aria-pressed={p.tipo === etapa.perfil}
            onClick={() => p.tipo !== etapa.perfil && aoMudar({ ...etapaPadrao(p.tipo), duracao: etapa.duracao })}
            title={p.descricao}
          >
            <Miniatura f={(t) => p.taxa(parametrosPadrao(p.tipo), t)} T={p.duracaoPadrao} />
            <strong>{p.nome}</strong>
            <span className="funcao-nome">{p.funcao}</span>
          </button>
        ))}
      </div>
      <div className="funcao-linha">
        <span className="etiqueta forte">{def.funcao}</span>
        <Formula latex={def.formaGeral} /> <span className="subtitulo">— {def.descricao}</span>
      </div>
      <div className="linha-campos">
        {def.parametros.map((p) => (
          <CampoNumero
            key={`${etapa.perfil}-${p.chave}`}
            rotulo={
              <>
                <span className="simbolo">{p.simbolo}</span> · {p.rotulo} <span className="unidade">({p.unidade})</span>
              </>
            }
            valor={etapa.parametros[p.chave]}
            dica={p.descricao}
            aoMudar={(v) => aoMudar({ ...etapa, parametros: { ...etapa.parametros, [p.chave]: v } })}
          />
        ))}
        <CampoNumero
          rotulo={
            <>
              Duração <span className="unidade">(s)</span>
            </>
          }
          valor={etapa.duracao}
          aoMudar={(v) => aoMudar({ ...etapa, duracao: v })}
        />
      </div>
    </div>
  );
}
