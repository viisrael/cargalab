import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './banco';
import { criarApp } from './app';
import type { ConfigAutenticacao } from './autenticacao';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const porta = Number(process.env.PORTA_SERVIDOR ?? process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';
const producao = process.env.NODE_ENV === 'production';

function lerAutenticacao(): ConfigAutenticacao | undefined {
  const usuario = process.env.CARGALAB_USUARIO?.trim();
  const senha = process.env.CARGALAB_SENHA;
  if (!usuario || !senha) {
    if (producao) {
      console.error('Defina CARGALAB_USUARIO e CARGALAB_SENHA para executar em produção.');
      process.exit(1);
    }
    return undefined;
  }
  if (producao && senha.length < 12) {
    console.error('CARGALAB_SENHA deve ter pelo menos 12 caracteres em produção.');
    process.exit(1);
  }
  // Sem segredo fixo, as sessões deixam de valer quando o servidor reinicia.
  const segredo = process.env.CARGALAB_SEGREDO_SESSAO || crypto.randomBytes(32).toString('hex');
  return { usuario, senha, segredo, duracaoHoras: Number(process.env.CARGALAB_SESSAO_HORAS ?? 12) };
}

const autenticacao = lerAutenticacao();
const banco = abrirBanco(process.env.CARGALAB_BANCO ?? path.join(raiz, 'dados', 'cargalab.sqlite'));

const { app, encerrar } = criarApp({
  banco,
  demoUrl: process.env.CARGALAB_DEMO_URL ?? 'http://127.0.0.1:4000',
  playtcgUrl: process.env.CARGALAB_PLAYTCG_URL || undefined,
  permitirExterno: process.env.CARGALAB_PERMITIR_EXTERNO === '1',
  pastaWeb: path.join(raiz, 'apps', 'web', 'dist'),
  autenticacao,
});

const servidor = app.listen(porta, host, () => {
  console.log(`Servidor do CargaLab em http://${host === '0.0.0.0' ? 'localhost' : host}:${porta}`);
  console.log(autenticacao ? `Acesso protegido: usuário "${autenticacao.usuario}".` : 'Acesso livre (sem CARGALAB_USUARIO/CARGALAB_SENHA).');
});

const sair = async () => {
  await encerrar();
  servidor.close();
  banco.fechar();
  process.exit(0);
};
process.on('SIGINT', sair);
process.on('SIGTERM', sair);
