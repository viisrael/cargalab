# CargaLab — Testes de carga orientados por Cálculo

Ferramenta que **planeja e executa testes de carga em uma API usando funções matemáticas** para controlar os acessos e, depois, **compara a carga programada com o que aconteceu** durante o teste.

> Como uma aplicação responde quando a quantidade de acessos permanece constante, aumenta gradualmente ou sofre um pico?

O usuário escolhe a API, o padrão de acessos `r(t)` (em requisições por segundo) e a duração. Antes de executar, a ferramenta mostra a quantidade prevista de requisições — a integral `N = ∫ r(t) dt` — e toda a memória de cálculo. Ao iniciar, o servidor Node.js dispara **requisições HTTP reais** seguindo o relógio e a função, independentemente da conclusão das respostas anteriores (teste por **taxa de chegada**, o mesmo princípio do executor `constant/ramping-arrival-rate` do k6), e registra cada resultado.

## Como executar

Requisitos: **Node.js 22+** e npm.

```bash
npm install
```

```bash
npm run dev
```

Isso sobe três processos separados:

| Processo | Endereço | Papel |
|---|---|---|
| API de demonstração | http://localhost:4000 | Sistema que recebe os acessos |
| Servidor do CargaLab | http://localhost:3001 | Controle dos testes, agendamento, medições, SQLite |
| Interface (Vite) | http://localhost:5173 | Configuração, execução e resultados — **abra esta** |

Testes automatizados (motor matemático, API de demonstração, executor e servidor):

```bash
npm test
```

Verificação de tipos de todos os pacotes:

```bash
npm run typecheck
```

### Primeiro resultado funcional

Na tela de Configuração, use o exemplo **"Primeiro resultado: 10 req/s × 10 s"** com a rota *Produtos — resposta rápida* e clique em **Iniciar teste**. A previsão é `N = ∫₀¹⁰ 10 dt = 100`; o resultado deve mostrar 100 programadas, 100 enviadas e 100 sucessos, com as equações de conferência marcadas com ✓.

## As telas

| Tela | O que se faz |
|---|---|
| **1 · Configuração** | Escolhe a API, o perfil (ou dois, em etapas), os parâmetros e a duração. Confere a previsão: gráficos de `r(t)` e `N(t)`, tabela por instante, domínio, imagem, derivada, primitiva, integral definida e limites na transição. |
| **2 · Execução** | Acompanha ao vivo (SSE) as programadas, enviadas, em andamento, respostas, erros e a fila da API de demonstração. Pode interromper o teste. |
| **3 · Resultados** | Resumo, gráficos por segundo, interpretação, memória de cálculo, histórico. Repete o cenário ou exporta CSV (por requisição ou por segundo). |
| **Cálculos** | Demonstra a matemática: um cartão por tipo de teste com a função estudada, a derivada e a integral na forma geral e as regras usadas; onde funções, derivadas, integrais e limites entram no teste; e um cálculo passo a passo editável, com o agendamento `N(tⱼ) = j` dos primeiros disparos. "Usar este cenário no teste" leva o cenário para a Configuração. |

## O que os resultados distinguem

| Categoria | Significado |
|---|---|
| **Programadas** | Quantas requisições deveriam ser iniciadas: `⌊N⌋` |
| **Enviadas** | Quantas o gerador conseguiu iniciar |
| **Não enviadas** | Perderam o horário por limitação **do gerador** (limite de simultâneas ou atraso do laço) |
| **Sucessos / falhas HTTP** | Respostas completas: 2xx/3xx ou 4xx/5xx |
| **Erros de conexão / timeouts** | Tentativas que não receberam resposta HTTP completa |
| **Canceladas** | Em andamento quando o usuário interrompeu |
| **Não iniciadas** | Ainda não tinham chegado ao horário quando o usuário interrompeu |

Duas igualdades são conferidas em toda execução:

```
programadas = enviadas + não enviadas + não iniciadas
enviadas    = sucessos + falhas HTTP + erros de conexão + timeouts + canceladas
```

Também são mostrados o **tempo médio** e o **p95** das respostas HTTP recebidas (o menor valor tal que pelo menos 95% das medições são menores ou iguais a ele — método do posto mais próximo) e o **atraso de disparo** (diferença entre o horário programado e o envio real), que mede a precisão do próprio gerador. Separar "não enviadas" de "falhas" evita atribuir à API um problema do gerador.

## A matemática no programa

Detalhes, fórmulas e exemplos conferidos à mão em [docs/MATEMATICA.md](docs/MATEMATICA.md).

| Módulo | Onde aparece |
|---|---|
| **Funções** | Seis perfis com parâmetros editáveis, classificação do tipo, domínio `[0, T]`, imagem `[mín, máx]` (pelos extremos e pontos críticos), gráfico e tabela. Validação de `r(t) ≥ 0` em todo o intervalo. |
| **Derivadas** | Regras da constante, potência, soma/subtração, produto e cadeia, com o desenvolvimento passo a passo. Interpretação: com que rapidez a taxa de acessos está mudando. |
| **Integrais** | Regras da constante, potência, soma, exponencial e trigonométrica, e integração por partes no perfil de pico. A primitiva dá `N(t)`, usada no **agendamento** dos disparos. |
| **Limites** | Cenários de duas etapas: limites laterais na transição, aproximações numéricas e conclusão (transição contínua ou salto, quando o limite bilateral não existe). |

| Tipo de teste | Função estudada | `r(t)` | Comportamento |
|---|---|---|---|
| Carga constante | Função constante | `r(t) = c` | Mesma taxa o tempo todo |
| Crescimento gradual | Função afim (1º grau) | `r(t) = a + bt` | Aumenta a um ritmo fixo |
| Crescimento acelerado | Função quadrática (2º grau) | `r(t) = a + bt + ct²` | Cresce cada vez mais rápido |
| Crescimento exponencial | Função exponencial | `r(t) = a·e^(kt)` | Cresce proporcionalmente ao próprio valor |
| Carga oscilante | Função trigonométrica (seno) | `r(t) = a + b·sen(ωt)` | Alterna maior e menor carga |
| Pico de acessos | Produto de funções (afim × exponencial) | `r(t) = a + b·t·e^(−kt)` | Sobe até um pico em `t = 1/k` e retorna |

O nome da função estudada aparece na escolha do perfil, na memória de cálculo, nos resultados e no histórico.

**Agendamento.** A j-ésima requisição (`j = 0, 1, …, ⌊N⌋ − 1`) é programada no instante `tⱼ` em que a quantidade acumulada atinge `j`: `N(tⱼ) = j`. Como `r(t) ≥ 0`, `N(t)` é não decrescente e `tⱼ` é encontrado por bissecção. Para `r(t) = 10` isso dá disparos a cada 0,1 s; para `r(t) = 5 + 2t`, disparos cada vez mais próximos.

**Conferência.** Cada integral analítica é comparada com a regra de Simpson e cada derivada com a diferença central; a diferença aparece na memória de cálculo.

## API de demonstração

Construída junto com a ferramenta para que a demonstração seja repetível. Os atrasos e limites são **simulados**; as requisições e medições são **reais**.

| Rota | Comportamento | Finalidade |
|---|---|---|
| `GET /produtos` | Resposta rápida | Conferir o funcionamento básico do gerador |
| `GET /produtos/lento?atraso=300&variacao=0` | Atraso configurável (ms) | Observar respostas demoradas e timeouts |
| `GET /produtos/fila` | `W` trabalhadores × `S` ms, fila de capacidade `Q`; com a fila cheia responde **503** | Observar espera, acúmulo e rejeições |
| `POST /login` | Recebe `{ "email", "password" }` e devolve `{ "accessToken", "expiresAt" }` (usuário `aluno@cargalab.dev`, senha `cargalab`) | Demonstrar o login antes do teste |
| `GET /produtos/protegido` | Resposta rápida, mas **401** sem `Authorization: Bearer <token>` | Testar uma rota que exige login |

Padrão: 4 trabalhadores × 200 ms (≈ 20 req/s) e fila de 20. Pode ser alterado pela tela de Configuração ("API de demonstração") ou por variáveis de ambiente (`DEMO_TRABALHADORES`, `DEMO_TEMPO_MS`, `DEMO_CAPACIDADE`, `DEMO_ATRASO_MS`).

Exemplo verificado: com a rampa `r(t) = 5 + 2t` contra `/produtos/fila`, a taxa passa de 20 req/s em `t = 7,5 s` — e é exatamente a partir do segundo 7 que a fila começa a se formar e o tempo de resposta sai de ~200 ms para ~550 ms.

## Rotas que exigem login

Na tela de Configuração, o cartão **Autenticação na API alvo** recebe a URL de login (POST), o usuário e a senha. Ao iniciar, o **servidor** faz o login **uma única vez**, lê o token da resposta e envia `Authorization: Bearer <token>` em todas as requisições do teste. Assim, o teste mede a rota escolhida, e não o login. O botão **Testar login** confere usuário, senha e onde está o token sem iniciar o teste.

- O corpo do login é `{ "<campo do usuário>": usuário, "<campo da senha>": senha }`. O padrão é `email` / `password`, e o token é lido em `accessToken`. Os três nomes são editáveis em "Formato do login"; caminhos com pontos (`data.token`) funcionam, e se o caminho não existir são tentados `access_token`, `token` e outros nomes comuns.
- Se o login falhar, o teste não começa e a mensagem mostra o status e o motivo devolvidos pela API. Se o token vencer antes do fim do teste, o teste também não começa.
- A senha **não é salva**: nem no SQLite, nem no histórico, nem no `localStorage`. O histórico guarda só a URL de login e o usuário; "Repetir cenário" traz o login de volta e pede a senha de novo.
- Nos resultados, respostas **401**, **403** e **429** ganham uma interpretação própria (token não aceito, sem permissão, limitador de taxa).

### PlayTCG

A lista de rotas traz o grupo **PlayTCG**, pelo DNS do ambiente de desenvolvimento (`https://dev-api-playtcg.t20tools.com`), com rotas de leitura do jogador (meus decks, notificações, perfil, ranking, check-ins) e uma pública, para comparação. Ao escolher uma delas, a autenticação é ligada com o login do gateway: `POST /api/auth/hybrid-login` com `email` e `password`, token em `accessToken`. Basta informar o e-mail e a senha de uma conta.

- **Captcha.** Fora do `localhost`, o login do PlayTCG exige o captcha do navegador (Turnstile) e, sem ele, responde *"Verificação de segurança inválida"*. O app Android não tem como resolver o captcha e se identifica com o cabeçalho `X-PlayTCG-Client: mobile-android`, que o AuthService aceita quando `Captcha:AllowMobileClientBypass` está ligado. As rotas do PlayTCG já trazem esse cabeçalho em "Cabeçalhos extras do login". Ele vai **só** no login, e o AuthService registra cada dispensa no log.
- **Outro ambiente.** `CARGALAB_PLAYTCG_URL` troca o endereço (por exemplo, `http://localhost:5100` para o gateway local). O endereço configurado é aceito mesmo sem `CARGALAB_PERMITIR_EXTERNO`; qualquer outro host externo continua exigindo essa variável. Use dev ou homologação: em produção, a carga divide a capacidade com os usuários reais.
- **Limitadores.** O gateway e alguns serviços limitam requisições **por usuário**. Como todas as requisições do teste usam o mesmo token, acima de poucos req/s aparecem respostas **429** — é o limitador funcionando, não a rota falhando. Para medir a rota sem o limitador, mantenha a taxa baixa.

## Arquitetura

```
packages/matematica   Motor matemático (TypeScript puro): perfis, derivadas, primitivas,
                      limites, validação, agendamento, estatística
apps/api-demo         API de demonstração (Node.js, sem dependências)
apps/servidor         Express + SQLite (better-sqlite3): executor, SSE, histórico, CSV
apps/web              React + TypeScript + Vite, Recharts (gráficos), KaTeX (fórmulas)
```

O navegador controla o teste; os disparos acontecem no servidor Node.js. O gerador e a API de demonstração rodam em processos separados — mesmo assim, os resultados descrevem o comportamento observado **naquele computador e naquela configuração**.

## Escopo e limites

- Execução local, **um teste por vez**, requisições **GET** para um endpoint por teste, com login opcional antes do primeiro disparo.
- Seis perfis configuráveis por campos numéricos; cenários de até **duas etapas**.
- Limites: duração total ≤ 120 s, taxa ≤ 300 req/s, ≤ 10 000 requisições, ≤ 500 simultâneas, timeout ≤ 30 s.
- Por segurança, só aceita endereços locais (`localhost`, `127.0.0.1`). Para testar uma API **sua** em outro endereço, defina `CARGALAB_PERMITIR_EXTERNO=1` ao iniciar o servidor. Não use a ferramenta contra serviços de terceiros.
- No Windows, a resolução dos temporizadores é de ~15 ms; por isso o atraso de disparo médio fica em torno de 7 ms (máx. ~15 ms). Isso aparece no resultado como "Atraso de disparo".

## Histórico e exportação

As execuções ficam em `dados/cargalab.sqlite` (tabelas `cenarios`, `execucoes` e `requisicoes`). Cada resultado pode ser exportado em CSV por requisição (horário programado, envio, conclusão, latência, status, desfecho) ou por segundo (taxa média programada, contagens, latências).

## Deploy e acesso

O [`Dockerfile`](Dockerfile) gera uma imagem com o servidor (porta 3000) e a API de demonstração em processos separados. Quando `CARGALAB_USUARIO` e `CARGALAB_SENHA` estão definidos, a interface pede login. Em produção eles são obrigatórios. Para uso local, sem essas variáveis, o acesso continua livre. Passo a passo para o Coolify em [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentação do projeto

- [docs/DEPLOY.md](docs/DEPLOY.md) — imagem Docker, deploy no Coolify e login

- [docs/MATEMATICA.md](docs/MATEMATICA.md) — os quatro módulos de Cálculo, com exemplos conferidos
- [docs/PROMPTS.md](docs/PROMPTS.md) — registro dos prompts usados no desenvolvimento
