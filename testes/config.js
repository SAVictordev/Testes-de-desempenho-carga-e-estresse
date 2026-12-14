// Configuração compartilhada por todos os testes da aula.
// Aqui ficam: o endereço da API, a "jornada" do usuário virtual,
// o monitor de métricas do servidor e os critérios de aprovação (thresholds).

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Gauge } from 'k6/metrics';

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Se uma requisição demorar mais que isso, o k6 conta como FALHA.
const TIMEOUT = __ENV.TIMEOUT || '5s';

// ---------- métricas personalizadas (vêm do servidor) ----------
const atrasoEventLoop = new Trend('servidor_atraso_event_loop_ms');
const memoriaServidor = new Gauge('servidor_memoria_mb');

// ---------- o que cada usuário virtual (VU) faz ----------
// Uma visita típica: vê a vitrine, abre um produto, às vezes compra,
// e às vezes consulta o painel de vendas (relatório).
export function jornadaDoUsuario() {
  // 1) Vitrine: lista os 20 primeiros produtos
  let res = http.get(`${BASE_URL}/api/produtos?limite=20`, {
    timeout: TIMEOUT,
    tags: { endpoint: 'listar' },
  });
  check(res, { 'listar: status 200': (r) => r.status === 200 });
  sleep(0.5); // "tempo de pensar" do usuário

  // 2) Detalhe de um produto aleatório
  const id = Math.floor(Math.random() * 50000) + 1;
  res = http.get(`${BASE_URL}/api/produtos/${id}`, {
    timeout: TIMEOUT,
    // "name" agrupa todas as URLs /api/produtos/123, /456... numa só linha
    tags: { endpoint: 'detalhe', name: `${BASE_URL}/api/produtos/:id` },
  });
  check(res, { 'detalhe: status 200': (r) => r.status === 200 });
  sleep(0.5);

  // 3) Compra (30% dos usuários)
  if (Math.random() < 0.3) {
    res = http.post(
      `${BASE_URL}/api/pedidos`,
      JSON.stringify({ produtoId: id, quantidade: 1 }),
      { timeout: TIMEOUT, headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'comprar' } },
    );
    check(res, { 'comprar: status 201': (r) => r.status === 201 });
  }

  // 4) Painel de vendas / relatório (50% dos usuários)
  if (Math.random() < 0.5) {
    res = http.get(`${BASE_URL}/api/relatorio`, {
      timeout: TIMEOUT,
      tags: { endpoint: 'relatorio' },
    });
    check(res, { 'relatorio: status 200': (r) => r.status === 200 });
  }

  sleep(1);
}

// ---------- monitor: lê /metricas do servidor a cada 2 s ----------
export function monitorarServidor() {
  const res = http.get(`${BASE_URL}/metricas`, { tags: { endpoint: 'metricas' } });
  if (res.status === 200) {
    const m = res.json();
    atrasoEventLoop.add(m.atrasoEventLoopMs);
    memoriaServidor.add(m.memoriaMB);
  }
  sleep(2);
}

// ---------- monta os cenários: usuários + monitor ----------
function emSegundos(duracao) {
  const m = /(?:(\d+)m)?(?:(\d+)s)?/.exec(duracao);
  return Number(m[1] || 0) * 60 + Number(m[2] || 0);
}

export function montarCenarios(estagios) {
  const total = estagios.reduce((soma, e) => soma + emSegundos(e.duration), 0);
  return {
    usuarios: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: estagios,
      gracefulRampDown: '5s',
      exec: 'usuarios',
    },
    monitor: {
      executor: 'constant-vus',
      vus: 1,
      duration: `${total}s`,
      exec: 'monitor',
    },
  };
}

// ---------- critérios de aprovação (SLA da aula) ----------
export const LIMITES = {
  // Visão geral (só as requisições dos usuários, sem o monitor)
  'http_req_failed{scenario:usuarios}': ['rate<0.01'], // menos de 1% de erros
  'http_req_duration{scenario:usuarios}': ['p(95)<500'], // 95% abaixo de 500 ms
  'checks{scenario:usuarios}': ['rate>0.99'],
  // Por endpoint -> é aqui que o gargalo aparece
  'http_req_duration{endpoint:listar}': ['p(95)<300'],
  'http_req_duration{endpoint:detalhe}': ['p(95)<200'],
  'http_req_duration{endpoint:comprar}': ['p(95)<300'],
  'http_req_duration{endpoint:relatorio}': ['p(95)<500'],
  // Saúde do servidor
  servidor_atraso_event_loop_ms: ['p(95)<100'],
};

export const ESTATISTICAS = ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'];
