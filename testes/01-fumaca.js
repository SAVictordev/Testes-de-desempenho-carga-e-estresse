// TESTE DE FUMAÇA (smoke) — 1 usuário por 30 s.
// Objetivo: garantir que o script e a API funcionam ANTES de aplicar carga.
// Rodar: k6 run testes/01-fumaca.js

import { jornadaDoUsuario, monitorarServidor, montarCenarios, ESTATISTICAS } from './config.js';

export const options = {
  scenarios: montarCenarios([{ duration: '30s', target: 1 }]),
  thresholds: {
    'http_req_failed{scenario:usuarios}': ['rate<0.01'],
    'checks{scenario:usuarios}': ['rate==1'],
  },
  summaryTrendStats: ESTATISTICAS,
};

export function usuarios() { jornadaDoUsuario(); }
export function monitor() { monitorarServidor(); }
