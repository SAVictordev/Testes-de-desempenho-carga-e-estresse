// TESTE DE PICO (spike) — um salto repentino de usuários (ex.: promoção relâmpago).
// Pergunta que responde: "o sistema aguenta o susto e se RECUPERA depois?"
// Rodar: k6 run testes/04-pico.js

import { jornadaDoUsuario, monitorarServidor, montarCenarios, LIMITES, ESTATISTICAS } from './config.js';

export const options = {
  scenarios: montarCenarios([
    { duration: '10s', target: 5 },   // movimento normal
    { duration: '20s', target: 5 },
    { duration: '10s', target: 120 }, // PICO repentino
    { duration: '30s', target: 120 },
    { duration: '10s', target: 5 },   // volta ao normal
    { duration: '30s', target: 5 },   // observar a recuperação
    { duration: '5s', target: 0 },
  ]),
  thresholds: LIMITES,
  summaryTrendStats: ESTATISTICAS,
};

export function usuarios() { jornadaDoUsuario(); }
export function monitor() { monitorarServidor(); }
