/** Histórico local em SQLite: cenários, execuções e requisições. */
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { CenarioConfig } from '@cargalab/matematica';
import type { RegistroRequisicao } from './executor';
import type { LoginAlvoSalvo } from './loginAlvo';
import type { Resumo, SegundoSerie } from './resultados';

export interface OpcoesSalvas {
  timeoutMs: number;
  maxConcorrentes: number;
  toleranciaAtrasoMs: number;
  /** Login feito antes do teste (sem a senha), quando a rota exigia autenticação. */
  autenticacao?: LoginAlvoSalvo;
}

export type EstadoSalvo = 'executando' | 'concluida' | 'interrompida' | 'erro';

export interface ExecucaoSalva {
  id: number;
  cenarioId: number;
  nome: string;
  alvoUrl: string;
  cenario: CenarioConfig;
  opcoes: OpcoesSalvas;
  estado: EstadoSalvo;
  iniciadoEm: string;
  finalizadoEm: string | null;
  duracaoRealMs: number | null;
  totalPrevisto: number;
  programadas: number;
  resumo: Resumo | null;
  serie: SegundoSerie[] | null;
}

export type ItemHistorico = Omit<ExecucaoSalva, 'serie' | 'cenario'> & { perfis: string[] };

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS cenarios (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nome        TEXT NOT NULL,
  config_json TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS execucoes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cenario_id      INTEGER NOT NULL REFERENCES cenarios(id),
  alvo_url        TEXT NOT NULL,
  opcoes_json     TEXT NOT NULL,
  estado          TEXT NOT NULL,
  iniciado_em     TEXT NOT NULL,
  finalizado_em   TEXT,
  duracao_real_ms REAL,
  total_previsto  REAL NOT NULL,
  programadas     INTEGER NOT NULL,
  resumo_json     TEXT,
  serie_json      TEXT
);
CREATE TABLE IF NOT EXISTS requisicoes (
  execucao_id   INTEGER NOT NULL REFERENCES execucoes(id) ON DELETE CASCADE,
  indice        INTEGER NOT NULL,
  etapa         INTEGER NOT NULL,
  programado_ms REAL NOT NULL,
  enviado_ms    REAL,
  concluido_ms  REAL,
  latencia_ms   REAL,
  status_http   INTEGER,
  desfecho      TEXT NOT NULL,
  motivo        TEXT,
  PRIMARY KEY (execucao_id, indice)
);
`;

interface LinhaExecucao {
  id: number;
  cenario_id: number;
  nome: string;
  config_json: string;
  alvo_url: string;
  opcoes_json: string;
  estado: EstadoSalvo;
  iniciado_em: string;
  finalizado_em: string | null;
  duracao_real_ms: number | null;
  total_previsto: number;
  programadas: number;
  resumo_json: string | null;
  serie_json: string | null;
}

function converter(l: LinhaExecucao): ExecucaoSalva {
  return {
    id: l.id,
    cenarioId: l.cenario_id,
    nome: l.nome,
    alvoUrl: l.alvo_url,
    cenario: JSON.parse(l.config_json),
    opcoes: JSON.parse(l.opcoes_json),
    estado: l.estado,
    iniciadoEm: l.iniciado_em,
    finalizadoEm: l.finalizado_em,
    duracaoRealMs: l.duracao_real_ms,
    totalPrevisto: l.total_previsto,
    programadas: l.programadas,
    resumo: l.resumo_json ? JSON.parse(l.resumo_json) : null,
    serie: l.serie_json ? JSON.parse(l.serie_json) : null,
  };
}

const SELECT_EXECUCAO = `
  SELECT e.*, c.nome, c.config_json FROM execucoes e JOIN cenarios c ON c.id = e.cenario_id`;

export function abrirBanco(caminho: string) {
  if (caminho !== ':memory:') fs.mkdirSync(path.dirname(caminho), { recursive: true });
  const db = new Database(caminho);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(ESQUEMA);

  // Execuções que estavam em andamento quando o servidor parou.
  db.prepare(`UPDATE execucoes SET estado = 'erro' WHERE estado = 'executando'`).run();

  const inserirCenario = db.prepare(`INSERT INTO cenarios (nome, config_json, criado_em) VALUES (?, ?, ?)`);
  const inserirExecucao = db.prepare(`
    INSERT INTO execucoes (cenario_id, alvo_url, opcoes_json, estado, iniciado_em, total_previsto, programadas)
    VALUES (?, ?, ?, 'executando', ?, ?, ?)`);
  const atualizarExecucao = db.prepare(`
    UPDATE execucoes SET estado = ?, finalizado_em = ?, duracao_real_ms = ?, resumo_json = ?, serie_json = ?
    WHERE id = ?`);
  const inserirRequisicao = db.prepare(`
    INSERT INTO requisicoes (execucao_id, indice, etapa, programado_ms, enviado_ms, concluido_ms, latencia_ms, status_http, desfecho, motivo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  return {
    db,

    criarExecucao(dados: {
      nome: string;
      cenario: CenarioConfig;
      alvoUrl: string;
      opcoes: OpcoesSalvas;
      totalPrevisto: number;
      programadas: number;
    }): number {
      return db.transaction(() => {
        const agora = new Date().toISOString();
        const cenarioId = Number(inserirCenario.run(dados.nome, JSON.stringify(dados.cenario), agora).lastInsertRowid);
        return Number(
          inserirExecucao.run(cenarioId, dados.alvoUrl, JSON.stringify(dados.opcoes), agora, dados.totalPrevisto, dados.programadas)
            .lastInsertRowid,
        );
      })();
    },

    finalizarExecucao(
      id: number,
      dados: { estado: EstadoSalvo; duracaoRealMs: number; resumo: Resumo; serie: SegundoSerie[]; registros: RegistroRequisicao[] },
    ) {
      db.transaction(() => {
        atualizarExecucao.run(
          dados.estado,
          new Date().toISOString(),
          dados.duracaoRealMs,
          JSON.stringify(dados.resumo),
          JSON.stringify(dados.serie),
          id,
        );
        for (const r of dados.registros) {
          inserirRequisicao.run(
            id, r.indice, r.etapa, r.programadoMs, r.enviadoMs, r.concluidoMs, r.latenciaMs, r.statusHttp, r.desfecho, r.motivo,
          );
        }
      })();
    },

    marcarErro(id: number) {
      db.prepare(`UPDATE execucoes SET estado = 'erro', finalizado_em = ? WHERE id = ?`).run(new Date().toISOString(), id);
    },

    obterExecucao(id: number): ExecucaoSalva | null {
      const l = db.prepare(`${SELECT_EXECUCAO} WHERE e.id = ?`).get(id) as LinhaExecucao | undefined;
      return l ? converter(l) : null;
    },

    listarExecucoes(limite = 100): ItemHistorico[] {
      const linhas = db.prepare(`${SELECT_EXECUCAO} ORDER BY e.id DESC LIMIT ?`).all(limite) as LinhaExecucao[];
      return linhas.map((l) => {
        const { serie: _s, cenario, ...resto } = converter(l);
        return { ...resto, perfis: cenario.etapas.map((e) => e.perfil) };
      });
    },

    listarRequisicoes(id: number): RegistroRequisicao[] {
      const linhas = db
        .prepare(`SELECT * FROM requisicoes WHERE execucao_id = ? ORDER BY indice`)
        .all(id) as Record<string, number | string | null>[];
      return linhas.map((l) => ({
        indice: l.indice as number,
        etapa: l.etapa as number,
        programadoMs: l.programado_ms as number,
        enviadoMs: l.enviado_ms as number | null,
        concluidoMs: l.concluido_ms as number | null,
        latenciaMs: l.latencia_ms as number | null,
        statusHttp: l.status_http as number | null,
        desfecho: l.desfecho as RegistroRequisicao['desfecho'],
        motivo: l.motivo as string | null,
      }));
    },

    excluirExecucao(id: number): boolean {
      return db.transaction(() => {
        const l = db.prepare(`SELECT cenario_id FROM execucoes WHERE id = ?`).get(id) as { cenario_id: number } | undefined;
        if (!l) return false;
        db.prepare(`DELETE FROM requisicoes WHERE execucao_id = ?`).run(id);
        db.prepare(`DELETE FROM execucoes WHERE id = ?`).run(id);
        db.prepare(`DELETE FROM cenarios WHERE id = ? AND NOT EXISTS (SELECT 1 FROM execucoes WHERE cenario_id = ?)`).run(
          l.cenario_id,
          l.cenario_id,
        );
        return true;
      })();
    },

    fechar() {
      db.close();
    },
  };
}

export type Banco = ReturnType<typeof abrirBanco>;
