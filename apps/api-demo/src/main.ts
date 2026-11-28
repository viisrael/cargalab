import { criarApiDemo } from './app';

const porta = Number(process.env.PORTA_DEMO ?? 4000);
const api = criarApiDemo({
  atrasoPadraoMs: Number(process.env.DEMO_ATRASO_MS ?? 300),
  fila: {
    trabalhadores: Number(process.env.DEMO_TRABALHADORES ?? 4),
    tempoProcessamentoMs: Number(process.env.DEMO_TEMPO_MS ?? 200),
    capacidade: Number(process.env.DEMO_CAPACIDADE ?? 20),
  },
});

api.servidor.listen(porta, '127.0.0.1', () => {
  const { fila } = api.config;
  console.log(`API de demonstração em http://localhost:${porta}`);
  console.log('  GET /produtos         resposta rápida');
  console.log(`  GET /produtos/lento   atraso de ${api.config.atrasoPadraoMs} ms (?atraso=ms&variacao=ms)`);
  console.log(
    `  GET /produtos/fila    ${fila.trabalhadores} trabalhadores × ${fila.tempoProcessamentoMs} ms, fila de ${fila.capacidade}` +
      ` (≈ ${Math.round((fila.trabalhadores * 1000) / Math.max(fila.tempoProcessamentoMs, 1))} req/s)`,
  );
});

const encerrar = () => api.fechar().then(() => process.exit(0));
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
