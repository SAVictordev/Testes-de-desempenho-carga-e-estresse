// TESTE DE CARGA — o volume ESPERADO de usuários (20 simultâneos).
// Pergunta que responde: "o sistema aguenta o dia a dia dentro do SLA?"
// Rodar: k6 run testes/02-carga.js

import { jornadaDoUsuario, monitorarServidor, montarCenarios, LIMITES, ESTATISTICAS } from './config.js';

const USUARIOS = Number(__ENV.USUARIOS || 20);

export const options = {
  scenarios: montarCenarios([
    { duration: '30s', target: USUARIOS }, // rampa de subida
    { duration: '1m', target: USUARIOS },  // carga estável (platô)
    { duration: '20s', target: 0 },        // rampa de descida
  ]),
  thresholds: LIMITES,
  summaryTrendStats: ESTATISTICAS,
};

export function usuarios() { jornadaDoUsuario(); }
export function monitor() { monitorarServidor(); }
