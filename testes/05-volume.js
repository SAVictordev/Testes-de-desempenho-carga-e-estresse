// TESTE DE VOLUME — poucos usuários, mas MUITOS DADOS por requisição.
// Pergunta que responde: "o desempenho se mantém quando a massa de dados cresce?"
// São 4 fases seguidas, cada uma pedindo uma lista maior de produtos.
// Rodar: k6 run testes/05-volume.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { BASE_URL, ESTATISTICAS } from './config.js';

const tamanhoResposta = new Trend('tamanho_resposta_kb');
const VOLUMES = ['100', '1000', '10000', '50000'];

function fase(limite, inicio) {
  return {
    executor: 'constant-vus',
    vus: 5,
    duration: '20s',
    startTime: inicio,
    exec: 'listar',
    env: { LIMITE: limite },
    tags: { volume: limite },
  };
}

export const options = {
  scenarios: {
    volume_100: fase('100', '0s'),
    volume_1000: fase('1000', '25s'),
    volume_10000: fase('10000', '50s'),
    volume_50000: fase('50000', '75s'),
  },
  // Um threshold por volume faz o resumo mostrar cada fase separada.
  thresholds: Object.fromEntries(
    VOLUMES.flatMap((v) => [
      [`http_req_duration{volume:${v}}`, ['p(95)<1000']],
      [`tamanho_resposta_kb{volume:${v}}`, ['avg>0']],
    ]),
  ),
  summaryTrendStats: ESTATISTICAS,
};

export function listar() {
  const res = http.get(`${BASE_URL}/api/produtos?limite=${__ENV.LIMITE}`, { timeout: '30s' });
  check(res, { 'status 200': (r) => r.status === 200 });
  tamanhoResposta.add(res.body ? res.body.length / 1024 : 0);
  sleep(1);
}
