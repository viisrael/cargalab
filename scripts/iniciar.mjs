/**
 * Inicia a API de demonstração e o servidor do CargaLab como dois
 * processos separados (usado no container). Se um deles terminar, o
 * outro é encerrado e o container sai com o mesmo código.
 */
import { spawn } from 'node:child_process';

let encerrando = false;

const processos = [
  { nome: 'api-demo', script: 'apps/api-demo/src/main.ts' },
  { nome: 'servidor', script: 'apps/servidor/src/main.ts' },
].map(({ nome, script }) => {
  const filho = spawn(process.execPath, ['--import', 'tsx', script], { stdio: 'inherit', env: process.env });
  filho.on('exit', (codigo, sinal) => {
    if (!encerrando) console.log(`[${nome}] terminou (${sinal ?? codigo}); encerrando o container.`);
    encerrar(codigo ?? 1);
  });
  return filho;
});

function encerrar(codigo) {
  if (encerrando) return;
  encerrando = true;
  for (const p of processos) if (p.exitCode === null && p.signalCode === null) p.kill('SIGTERM');
  setTimeout(() => process.exit(codigo), 5000).unref();
  Promise.all(
    processos.map((p) => (p.exitCode === null && p.signalCode === null ? new Promise((r) => p.on('exit', r)) : null)),
  ).then(() => process.exit(codigo));
}

process.on('SIGTERM', () => encerrar(0));
process.on('SIGINT', () => encerrar(0));
