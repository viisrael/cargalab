# A matemática do CargaLab

Este documento descreve os quatro módulos de Cálculo implementados em [`packages/matematica`](../packages/matematica/src) e os exemplos usados para conferi-los. Todos os valores abaixo são verificados pelos testes automatizados em [`packages/matematica/test`](../packages/matematica/test).

Notação: `t` é o tempo em segundos e `r(t)` é a taxa de requisições por segundo (req/s). `N(t) = ∫₀ᵗ r(s) ds` é a quantidade acumulada de requisições até o instante `t`.

---

## 1. Funções

Cada perfil tem parâmetros editáveis, identificação do tipo, domínio, imagem e representação gráfica e em tabela.

| Tipo de teste | Função estudada | `r(t)` | `r'(t)` | `∫ r(t) dt` | Exemplo padrão |
|---|---|---|---|---|---|
| Carga constante | Função constante | `c` | `0` | `ct + C` | `r(t) = 10` |
| Crescimento gradual | Função afim (1º grau) | `a + bt` | `b` | `at + bt²/2 + C` | `r(t) = 5 + 2t` |
| Crescimento acelerado | Função quadrática (2º grau) | `a + bt + ct²` | `b + 2ct` | `at + bt²/2 + ct³/3 + C` | `r(t) = 5 + 0,2t²` |
| Crescimento exponencial | Função exponencial | `a·e^(kt)` | `ak·e^(kt)` | `(a/k)·e^(kt) + C` | `r(t) = 5e^(0,1t)` |
| Carga oscilante | Função trigonométrica (seno) | `a + b·sen(ωt)` | `bω·cos(ωt)` | `at − (b/ω)·cos(ωt) + C` | `r(t) = 10 + 5 sen(t)` |
| Pico de acessos | Produto de funções (afim × exponencial) | `a + b·t·e^(−kt)` | `b·e^(−kt)(1 − kt)` | `at − (b/k²)(kt + 1)·e^(−kt) + C` | `r(t) = 5 + 50t·e^(−t)` |

A aba **Cálculos** da interface mostra esta tabela com as fórmulas renderizadas e o desenvolvimento passo a passo de cada uma.

**Domínio.** Cada etapa é definida em `D = [0, T]`, onde `T` é a duração. Em cenários de duas etapas, a segunda usa o tempo local `τ = t − T₁`.

**Imagem.** Uma função contínua em um intervalo fechado atinge mínimo e máximo nas extremidades ou nos pontos críticos (`r'(t) = 0`). O programa avalia `r` em `0`, `T` e em cada ponto crítico:

| Perfil | Pontos críticos em `(0, T)` |
|---|---|
| Quadrática | `t = −b / (2c)` |
| Trigonométrica | `ωt = π/2 + nπ`, isto é, `t = (π/2 + nπ)/ω` |
| Composto | `t = 1/k` (o pico) |

Exemplo: `r(t) = 2 + 5 sen(t)` em `[0, 10]` tem mínimo `−3` em `t = 3π/2 ≈ 4,71 s`, então o cenário é **recusado**: a taxa não pode ser negativa. Já `r(t) = 10 + 5 sen(t)` tem imagem `[5, 15]` e é aceito.

**Validação.** Além de `r(t) ≥ 0` em todo o intervalo, o programa exige `k ≠ 0` na exponencial, `ω > 0` na senoide, `k > 0` no pico, duração positiva e respeita os limites de taxa máxima, duração total e quantidade de requisições.

---

## 2. Derivadas

Interpretação: **com que rapidez a taxa de acessos está mudando** (em req/s por segundo).

| Regra | Enunciado | Onde aparece |
|---|---|---|
| Constante | `(k)' = 0` | Termo fixo de todos os perfis; o perfil constante inteiro |
| Potência | `(tⁿ)' = n·tⁿ⁻¹` | Afim (`n = 1`), quadrática (`n = 2`), o fator `t` do pico |
| Soma/subtração | `(f ± g)' = f' ± g'` | Perfis formados por mais de um termo |
| Produto | `(f·g)' = f'g + fg'` | Pico: `t·e^(−kt)` |
| Cadeia | `(f(u))' = f'(u)·u'` | `e^(kt)`, `sen(ωt)`, `e^(−kt)` |

Resultados:

| Perfil | `r'(t)` | Regras |
|---|---|---|
| `10` | `0` | constante |
| `5 + 2t` | `2` | soma, constante, potência |
| `5 + 0,2t²` | `0,4t` | soma, constante, potência |
| `5e^(0,1t)` | `0,5e^(0,1t)` | cadeia (`u = 0,1t`) |
| `10 + 5 sen(t)` | `5 cos(t)` | soma, constante, cadeia |
| `5 + 50t·e^(−t)` | `50e^(−t)(1 − t)` | soma, constante, produto, potência, cadeia |

Desenvolvimento do perfil de pico, que motiva a regra do produto:

```
d/dt (t·e^(−t)) = (t)'·e^(−t) + t·(e^(−t))'      regra do produto
                = 1·e^(−t) + t·(−e^(−t))           potência e cadeia (u = −t)
                = e^(−t)(1 − t)
r'(t)           = 50e^(−t)(1 − t)
```

`r'(t) > 0` para `t < 1` (subida), `r'(1) = 0` (pico, `r(1) = 5 + 50/e ≈ 23,39 req/s`) e `r'(t) < 0` depois (descida).

No exemplo do enunciado, `r(t) = 5 + 2t` dá `r'(t) = 2`: a cada segundo, a taxa aumenta 2 req/s.

---

## 3. Integrais

A primitiva `R(t)` calculada pelas regras do modelo dá a quantidade acumulada pelo Teorema Fundamental do Cálculo: `N = R(T) − R(0)`.

| Regra | Enunciado |
|---|---|
| Constante | `∫k dt = kt + C` |
| Potência | `∫tⁿ dt = tⁿ⁺¹/(n+1) + C` |
| Soma/subtração | `∫(f ± g) dt = ∫f dt ± ∫g dt` |
| Exponencial | `∫e^(kt) dt = e^(kt)/k + C` |
| Trigonométrica | `∫sen(ωt) dt = −cos(ωt)/ω + C` |
| Por partes | `∫u dv = uv − ∫v du` |

Integrais definidas em `[0, 10]` (conferidas nos testes):

| Perfil | Primitiva `R(t)` | `N = ∫₀¹⁰ r(t) dt` | Programadas `⌊N⌋` |
|---|---|---|---|
| `10` | `10t` | `100` | 100 |
| `5 + 2t` | `5t + t²` | `150` | 150 |
| `5 + 0,2t²` | `5t + (0,2/3)t³` | `50 + 200/3 ≈ 116,667` | 116 |
| `5e^(0,1t)` | `50e^(0,1t)` | `50(e − 1) ≈ 85,914` | 85 |
| `10 + 5 sen(t)` | `10t − 5cos(t)` | `100 + 5(1 − cos 10) ≈ 109,195` | 109 |
| `5 + 50t·e^(−t)` | `5t − 50(t + 1)e^(−t)` | `50 + 50(1 − 11e^(−10)) ≈ 99,975` | 99 |

Exemplo do enunciado:

```
N = ∫₀¹⁰ (5 + 2t) dt = [5t + t²]₀¹⁰ = (50 + 100) − 0 = 150
```

| Instante | Taxa programada | Quantidade acumulada prevista |
|---|---|---|
| Início | 5 req/s | 0 |
| Após 5 s | 15 req/s | 50 |
| Após 10 s | 25 req/s | 150 |

Integração por partes no perfil de pico (`u = t`, `dv = e^(−kt) dt`, logo `du = dt`, `v = −e^(−kt)/k`):

```
∫t·e^(−kt) dt = −(t/k)e^(−kt) + (1/k)∫e^(−kt) dt
              = −(t/k)e^(−kt) − (1/k²)e^(−kt)
              = −e^(−kt)(kt + 1)/k²
```

**Por que `⌊N⌋`.** Só se envia um número inteiro de requisições. Quando `N` não é inteiro, a ferramenta avisa e programa a parte inteira.

**Uso no agendamento.** A j-ésima requisição sai no instante `tⱼ` tal que `N(tⱼ) = j`, para `j = 0, …, ⌊N⌋ − 1`. Como `r ≥ 0`, `N` é não decrescente e a equação é resolvida por bissecção. Com `r(t) = 5 + 2t`: `N(1) = 6`, então 6 disparos caem no primeiro segundo; `N(10) − N(9) = 24` caem no último.

**Conferência numérica.** A regra de Simpson com 2000 subintervalos reproduz cada integral com diferença menor que `10⁻⁶`; a diferença central `[r(t+h) − r(t−h)]/2h` reproduz cada derivada com erro relativo menor que `10⁻⁴`.

---

## 4. Limites

O usuário pode montar um cenário com até duas etapas e analisar a transição em `t = T₁`. Como cada etapa é contínua no seu intervalo:

```
lim_{t→T₁⁻} r(t) = r₁(T₁)          (fim da etapa 1)
lim_{t→T₁⁺} r(t) = r₂(0)           (início da etapa 2, tempo local τ = t − T₁)
```

O programa também mostra uma tabela de aproximações `r(T₁ − h)` e `r(T₁ + h)` para `h = 1; 0,1; 0,01; 0,001`.

| Cenário | Limite à esquerda | Limite à direita | Conclusão |
|---|---|---|---|
| **Transição contínua**: `5 + 2t` por 10 s, depois `25` | 25 | 25 | O limite existe e vale 25; a carga é contínua em `t = 10` |
| **Mudança brusca**: `10` por 5 s, depois `40` | 10 | 40 | Os limites laterais diferem: o limite bilateral **não existe** (salto de 30 req/s) |

A inexistência do limite é uma característica válida do cenário: permite comparar o comportamento da API diante de uma mudança suave e de um salto de carga. Por convenção, o valor no ponto pertence à segunda etapa: `r(T₁) = r₂(0)`.

O total do cenário usa a aditividade da integral: `N = ∫₀^(T₁+T₂) r(t) dt = N₁ + N₂` (no exemplo contínuo, `150 + 125 = 275`).

---

## Estatística das medições

- **Tempo médio**: média aritmética das latências das respostas HTTP completas (sucessos e falhas HTTP). Timeouts e erros de conexão não entram.
- **p95**: método do posto mais próximo — o valor na posição `⌈0,95·n⌉` da lista ordenada. É o menor valor tal que pelo menos 95% das medições são menores ou iguais a ele. Ex.: para 1, 2, …, 20, o p95 é 19.
