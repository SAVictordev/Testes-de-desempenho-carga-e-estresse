# Aula prática: testes de desempenho com k6

> **Tema 4: Ferramentas para teste de desempenho, carga e estresse**
> **Grupo:** Victor e Jaqueline · **Ferramenta:** [k6](https://grafana.com/docs/k6/latest/) · **Duração:** 15 min

Nesta aula, vamos simular 20 usuários numa API, descobrir onde ela trava, corrigir o problema e provar com números que a correção funcionou.

---

## Tipos de teste

**Teste de desempenho** é o nome geral: mede tempo de resposta, vazão e uso de recursos. Os outros tipos respondem a perguntas diferentes:

| Tipo | Pergunta | Formato da carga |
|---|---|---|
| **Carga** | Aguenta o volume esperado? | Sobe até o normal e se mantém |
| **Estresse** | Onde está o limite? | Sobe em degraus até quebrar |
| **Volume** | Aguenta muitos dados? | Poucos usuários, respostas enormes |
| **Pico** | Aguenta um salto repentino? | Sobe de repente e depois volta |

Antes de todos, roda-se o **teste de fumaça**: 1 usuário, só para confirmar que tudo funciona.

---

## Como o k6 funciona

O k6 executa um script JavaScript várias vezes ao mesmo tempo, simulando usuários, e mede tudo.

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 20,             // 20 usuários virtuais
  duration: '1m',      // durante 1 minuto
  thresholds: {        // critérios de aprovação (SLA)
    http_req_duration: ['p(95)<500'],  // 95% abaixo de 500 ms
    http_req_failed: ['rate<0.01'],    // menos de 1% de erros
  },
};

export default function () {   // o que cada usuário faz
  const res = http.get('http://localhost:3000/api/produtos');
  check(res, { 'status 200': (r) => r.status === 200 });
  sleep(1);                     // pausa, como uma pessoa real
}
```

**Por que k6?** É um único executável, os testes são em JavaScript e o painel de gráficos já vem embutido. JMeter e Gatling precisam de Java.

---

## Preparar o ambiente

1. Instale o **Node.js 18+**: <https://nodejs.org>
2. Instale o **k6** pelo Prompt de Comando (cmd):
   ```bash
   winget install k6 --source winget
   ```
3. Baixe o projeto e abra no VS Code:
   ```bash
   git clone https://github.com/SAVictordev/Testes-de-desempenho-carga-e-estresse.git
   cd aula-k6
   code .
   ```
4. Abra **dois terminais** do tipo **Command Prompt** (cmd). No VS Code, clique na setinha ao lado do **+** do terminal e escolha **Command Prompt**. Com `Ctrl + Shift + 5`, o terminal se divide em dois.

> Todos os comandos deste roteiro são para o **cmd**. A linha do terminal deve começar com `C:\...>`.

---

## Passo a passo da prática

### Passo 1: Subir a API (Terminal 1)

```bash
npm run api
```

É uma "loja" com 50.000 produtos. Ela tem um **gargalo escondido**, e a turma vai descobrir qual é pelos números.

### Passo 2: Teste de fumaça (Terminal 2)

```bash
k6 run testes/01-fumaca.js
```

Leva 30 s. Se tudo ficar ✓, o teste está funcionando.

### Passo 3: Teste de carga

20 usuários por cerca de 2 minutos, com painel de gráficos ao vivo. Rode um comando por vez:

```bash
set K6_WEB_DASHBOARD=true
k6 run testes/02-carga.js
```

Se deu certo, aparece a linha `web dashboard: http://127.0.0.1:5665` no começo da saída. Abra **<http://localhost:5665>** no navegador **enquanto o teste roda**.

> ⚠️ Com o painel aberto, o k6 não mostra o resumo final. Quando o teste terminar, **feche a aba do painel** e o resumo aparece no terminal.

Para guardar os gráficos e ver depois, salve um relatório HTML:

```bash
set K6_WEB_DASHBOARD=true
set K6_WEB_DASHBOARD_EXPORT=resultados/carga.html
k6 run testes/02-carga.js
```

### Passo 4: Ler os resultados

No resumo do final, olhe nesta ordem:

1. **Thresholds:** cada critério aparece com ✓ (passou) ou ✗ (falhou).
2. **Erros** (`http_req_failed`): se houver erros, os outros números perdem valor.
3. **Tempo** (`http_req_duration`): olhe o **p95**, não a média. O p95 é o tempo abaixo do qual ficam 95% dos usuários.
4. **Por rota** (linhas `{endpoint:...}`): qual rota está mais lenta?
5. **Servidor** (`servidor_atraso_event_loop_ms`): se estiver alto, algo está travando a CPU.

### Passo 5: Achar o gargalo

- **Sintoma:** várias rotas falham no SLA, até as mais simples.
- **Pista:** a rota `relatorio` tem o maior p95 e o servidor está atrasado.
- **Causa:** em `api/servidor.js`, a função `calcularRelatorio()` faz um cálculo pesado a cada chamada. Como o Node.js atende tudo numa única fila, **todas as outras rotas ficam esperando**.
- **Correção:** guardar o relatório em cache por 10 segundos.

### Passo 6: Corrigir e comparar

No Terminal 1, pare a API (`Ctrl + C`) e suba a versão corrigida:

```bash
npm run api:otimizado
```

Rode o **Passo 3** de novo e compare:

| Métrica | Antes (aprox.) | Depois (aprox.) |
|---|---|---|
| p95 geral | 150 a 400 ms | abaixo de 100 ms |
| p95 do relatório | 200 a 500 ms | abaixo de 60 ms |
| p95 do detalhe do produto | perto de 100 ms | abaixo de 10 ms |
| p95 da compra | acima de 300 ms ✗ | abaixo de 100 ms |
| Requisições por segundo | cerca de 27 | cerca de 29 |
| Thresholds que falharam | compra e atraso do servidor | nenhum |

O esperado é que **todas** as rotas fiquem mais rápidas, não só o relatório.

> 🎯 **Lição:** um gargalo num único ponto pode deixar o sistema inteiro lento.

---

## Para praticar depois

| Teste | Comando |
|---|---|
| Estresse (até 150 usuários) | `k6 run testes/03-estresse.js` |
| Pico (salto de 5 para 120) | `k6 run testes/04-pico.js` |
| Volume (listas de até 50.000 itens) | `k6 run testes/05-volume.js` |
| Carga com outro número de usuários | `k6 run -e USUARIOS=40 testes/02-carga.js` |

Desafio: em quantos usuários a versão original quebra? E a corrigida?

---

## Problemas comuns

| Problema | Solução |
|---|---|
| `k6` não é reconhecido | Feche e abra o terminal (ou o VS Code) depois de instalar |
| `connection refused` | A API não está rodando no Terminal 1 |
| Porta 3000 em uso | Já existe uma API aberta em outro terminal |
| Painel em `localhost:5665` não abre | Rode `set K6_WEB_DASHBOARD=true` no mesmo terminal, antes do `k6 run`, e abra a página enquanto o teste roda |
| Teste terminou, mas o resumo não aparece | Feche a aba `localhost:5665` no navegador |
| `thresholds have been crossed` | Não é erro: o sistema não atendeu ao SLA, e é isso que queremos ver |

---

## Estrutura do repositório

```
aula-k6/
├── api/servidor.js     # API da loja (com o gargalo)
├── testes/
│   ├── config.js       # jornada do usuário e critérios (SLA)
│   ├── 01-fumaca.js
│   ├── 02-carga.js
│   ├── 03-estresse.js
│   ├── 04-pico.js
│   └── 05-volume.js
└── resultados/         # relatórios gerados
```

## Referências

- Documentação do k6: <https://grafana.com/docs/k6/latest/>
- Tipos de teste: <https://grafana.com/docs/k6/latest/testing-guides/test-types/>
- JMeter: <https://jmeter.apache.org/> · Gatling: <https://gatling.io/>
