# Deploy no Coolify

O CargaLab é publicado como **uma imagem Docker** (o [`Dockerfile`](../Dockerfile) na raiz). O container roda dois processos separados:

| Processo | Endereço no container | Exposto? |
|---|---|---|
| Servidor do CargaLab + interface compilada | `0.0.0.0:3000` | Sim, é a porta da aplicação |
| API de demonstração | `127.0.0.1:4000` | Não, só o servidor a acessa |

Como o servidor só aceita alvos em `localhost`, a ferramenta publicada só consegue gerar carga contra a própria API de demonstração, nunca contra sites de terceiros.

## Passo a passo

1. **Novo recurso.** No projeto do Coolify: *+ New* → *Private Repository (with GitHub App)*. Se ainda não houver um GitHub App, use *Private Repository (with Deploy Key)* e cadastre a chave em *GitHub → cargalab → Settings → Deploy keys*. Repositório: `viisrael/cargalab`, branch `main`.
2. **Build pack:** `Dockerfile`. Base directory `/` e Dockerfile `/Dockerfile`.
3. **Porta:** em *Ports Exposes*, informe `3000`.
4. **Domínio:** informe o domínio em *Domains* (ex.: `https://cargalab.seudominio.com`). O Coolify emite o certificado HTTPS.
5. **Variáveis de ambiente** (*Environment Variables*). Desmarque *Build Variable*, porque elas só são usadas na execução:

   | Variável | Valor |
   |---|---|
   | `CARGALAB_USUARIO` | usuário de acesso |
   | `CARGALAB_SENHA` | senha de acesso (12+ caracteres) |
   | `CARGALAB_SEGREDO_SESSAO` | 64 caracteres hexadecimais aleatórios |

   Os valores gerados para este projeto estão no arquivo `.env` local, que não é versionado. Para gerar outra chave de sessão:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

6. **Armazenamento persistente** (*Persistent Storage* → *Add* → *Volume*). Destino (*Destination Path*): `/app/dados`. É ali que fica o SQLite com o histórico. Sem o volume, o histórico some a cada deploy.
7. **Health check.** O Dockerfile já declara um `HEALTHCHECK` em `/api/saude`. Se preferir configurar no Coolify: path `/api/saude`, porta `3000`.
8. **Deploy.** Ao abrir o domínio aparece a tela de login.

**Deploy automático.** No Coolify desta máquina (WSL), o webhook do GitHub não chega, então o deploy a cada push é feito por um vigia no cron: [`scripts/coolify-autodeploy`](../scripts/coolify-autodeploy/README.md). Um push na `main` que muda a imagem entra na fila do Coolify em até um minuto.

Mantenha **uma réplica só**: o histórico é um arquivo SQLite e o servidor executa um teste por vez.

## Variáveis disponíveis

| Variável | Padrão no container | Para que serve |
|---|---|---|
| `CARGALAB_USUARIO`, `CARGALAB_SENHA` | — (obrigatórias) | Credenciais de acesso. Sem elas o container não sobe. |
| `CARGALAB_SEGREDO_SESSAO` | aleatório a cada início | Assina o cookie de sessão. Com valor fixo, as sessões sobrevivem a reinícios. |
| `CARGALAB_SESSAO_HORAS` | `12` | Validade do login |
| `CARGALAB_PLAYTCG_URL` | `https://dev-api-playtcg.t20tools.com` | Gateway do PlayTCG nos atalhos de rotas autenticadas. Este endereço é aceito sem `CARGALAB_PERMITIR_EXTERNO`. |
| `DEMO_TRABALHADORES`, `DEMO_TEMPO_MS`, `DEMO_CAPACIDADE`, `DEMO_ATRASO_MS` | `4`, `200`, `20`, `300` | Comportamento da API de demonstração |
| `PORTA_SERVIDOR` | `3000` | Porta do servidor |
| `CARGALAB_BANCO` | `/app/dados/cargalab.sqlite` | Caminho do SQLite |

## Como o acesso funciona

- O login (`POST /api/login`) compara usuário e senha em tempo constante e devolve um cookie `HttpOnly`, `SameSite=Strict` e `Secure` (atrás do HTTPS do Coolify). O cookie contém um token assinado com HMAC-SHA256 e tem validade definida.
- Todas as rotas `/api/*` exigem a sessão, exceto `/api/login`, `/api/logout`, `/api/sessao` e `/api/saude`.
- Depois de 5 tentativas erradas, o IP fica bloqueado por 5 minutos.
- Em produção (`NODE_ENV=production`, o padrão da imagem), o servidor não sobe sem usuário e senha, nem com senha de menos de 12 caracteres.

## Testar a imagem localmente

O Docker está no WSL. Na pasta do projeto, dentro do WSL (`/mnt/d/repos/CargaLab`):

```bash
docker build -t cargalab .
```

```bash
docker run --rm --env-file .env -p 3300:3000 -v cargalab-dados:/app/dados cargalab
```

Depois abra http://localhost:3300.

No Linux, o atraso de disparo medido dentro do container fica abaixo de 1 ms (média). No Windows ficava em ~7 ms, por causa da resolução dos temporizadores.
