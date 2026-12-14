// TESTE DE ESTRESSE — sobe em degraus ALÉM do esperado até o sistema quebrar.
// Pergunta que responde: "qual é o limite e como o sistema falha?"
// O teste é interrompido sozinho se mais de 10% das requisições falharem.
// Rodar: k6 run testes/03-estresse.js

import { jornadaDoUsuario, monitorarServidor, montarCenarios, LIMITES, ESTATISTICAS } from './config.js';

export const options = {
  scenarios: montarCenarios([
    { duration: '20s', target: 20 },  // degrau 1: carga normal
    { duration: '30s', target: 20 },
    { duration: '20s', target: 50 },  // degrau 2: 2,5x o normal
    { duration: '30s', target: 50 },
    { duration: '20s', target: 100 }, // degrau 3: 5x o normal
    { duration: '30s', target: 100 },
    { duration: '20s', target: 150 }, // degrau 4: 7,5x o normal
    { duration: '30s', target: 150 },
    { duration: '20s', target: 0 },   // recuperação
  ]),
  thresholds: {
    ...LIMITES,
    'http_req_failed{scenario:usuarios}': [
      { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '10s' },
    ],
  },
  summaryTrendStats: ESTATISTICAS,
};

export function usuarios() { jornadaDoUsuario(); }
export function monitor() { monitorarServidor(); }
