// API de demonstração para a aula prática de testes de desempenho com k6.
// Não precisa instalar nada: só Node.js 18+  ->  node api/servidor.js
//
// Ela tem um GARGALO PROPOSITAL na rota /api/relatorio (cálculo pesado e
// síncrono que trava o event loop do Node). Na versão "otimizada"
// (node api/servidor.js --otimizado) o relatório fica em cache e o gargalo some.

const http = require('http');
const { URL } = require('url');

const PORTA = Number(process.env.PORTA || 3000);
// Modo otimizado: `node api/servidor.js --otimizado` (funciona em qualquer sistema)
const MODO =
  process.argv.includes('--otimizado') || process.env.MODO === 'otimizado' ? 'otimizado' : 'original';

// ---------- "banco de dados" em memória ----------
const CATEGORIAS = ['Higiene', 'Beleza', 'Vitaminas', 'Infantil', 'Bem-estar'];
function gerarProduto(id) {
  return {
    id,
    nome: `Produto ${id}`,
    categoria: CATEGORIAS[id % CATEGORIAS.length],
    preco: Number(((id * 7.31) % 200 + 5).toFixed(2)),
    estoque: (id * 13) % 500,
    descricao: 'Item gerado automaticamente para o teste de volume. '.repeat(2),
  };
}
const PRODUTOS = Array.from({ length: 50000 }, (_, i) => gerarProduto(i + 1));
const pedidos = [];

// ---------- o gargalo ----------
function calcularRelatorio() {
  // Simula uma consulta/agregação cara feita de forma ineficiente:
  // percorre o catálogo inteiro várias vezes, de forma SÍNCRONA.
  const totais = {};
  for (let passada = 0; passada < 40; passada++) {
    for (const p of PRODUTOS) {
      totais[p.categoria] = (totais[p.categoria] || 0) + p.preco * p.estoque;
      totais._ruido = (totais._ruido || 0) + Math.sqrt(p.preco * passada + 1); // trabalho extra de CPU
    }
  }
  delete totais._ruido;
  return {
    geradoEm: new Date().toISOString(),
    totalPorCategoria: totais,
    totalDePedidos: pedidos.length,
  };
}

let cacheRelatorio = null;
let cacheValidoAte = 0;
function obterRelatorio() {
  if (MODO === 'otimizado') {
    const agora = Date.now();
    if (!cacheRelatorio || agora > cacheValidoAte) {
      cacheRelatorio = calcularRelatorio();
      cacheValidoAte = agora + 10_000; // cache de 10 segundos
    }
    return cacheRelatorio;
  }
  return calcularRelatorio();
}

// ---------- métricas do lado do servidor ----------
const metricas = { requisicoes: 0, erros: 0, porRota: {} };
let atrasoEventLoopMs = 0;
let ultimoTique = Date.now();
setInterval(() => {
  const agora = Date.now();
  atrasoEventLoopMs = Math.max(0, agora - ultimoTique - 500);
  ultimoTique = agora;
}, 500).unref();

// ---------- utilidades ----------
function responder(res, status, corpo) {
  const json = JSON.stringify(corpo);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(json),
  });
  res.end(json);
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (parte) => {
      dados += parte;
      if (dados.length > 1e6) reject(new Error('corpo muito grande'));
    });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); } catch (e) { reject(e); }
    });
  });
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- rotas ----------
async function rotear(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const rota = `${req.method} ${url.pathname.replace(/\/\d+$/, '/:id')}`;
  metricas.requisicoes++;
  metricas.porRota[rota] = (metricas.porRota[rota] || 0) + 1;

  // Página inicial: mostra as rotas disponíveis
  if (req.method === 'GET' && url.pathname === '/') {
    return responder(res, 200, {
      mensagem: 'API da aula de k6 funcionando!',
      modo: MODO,
      rotas: [
        'GET  /api/saude',
        'GET  /api/produtos?limite=5',
        'GET  /api/produtos/1',
        'POST /api/pedidos',
        'GET  /api/relatorio',
        'GET  /metricas',
      ],
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/saude') {
    return responder(res, 200, { status: 'ok', modo: MODO });
  }

  // Lista com paginação -> usada no teste de VOLUME
  if (req.method === 'GET' && url.pathname === '/api/produtos') {
    const limite = Math.min(Number(url.searchParams.get('limite') || 20), 50000);
    const pagina = Math.max(Number(url.searchParams.get('pagina') || 1), 1);
    const inicio = (pagina - 1) * limite;
    return responder(res, 200, {
      pagina,
      limite,
      total: PRODUTOS.length,
      itens: PRODUTOS.slice(inicio, inicio + limite),
    });
  }

  const matchProduto = url.pathname.match(/^\/api\/produtos\/(\d+)$/);
  if (req.method === 'GET' && matchProduto) {
    const produto = PRODUTOS[Number(matchProduto[1]) - 1];
    if (!produto) return responder(res, 404, { erro: 'produto não encontrado' });
    return responder(res, 200, produto);
  }

  if (req.method === 'POST' && url.pathname === '/api/pedidos') {
    const corpo = await lerCorpo(req);
    if (!corpo.produtoId || !corpo.quantidade) {
      return responder(res, 400, { erro: 'produtoId e quantidade são obrigatórios' });
    }
    await esperar(15); // simula a gravação no banco (I/O, não trava o Node)
    const pedido = { id: pedidos.length + 1, ...corpo, criadoEm: new Date().toISOString() };
    pedidos.push(pedido);
    if (pedidos.length > 10000) pedidos.shift();
    return responder(res, 201, pedido);
  }

  if (req.method === 'GET' && url.pathname === '/api/relatorio') {
    return responder(res, 200, obterRelatorio());
  }

  // Métricas do servidor -> usadas na etapa de COLETA DE MÉTRICAS
  if (req.method === 'GET' && url.pathname === '/metricas') {
    const mem = process.memoryUsage();
    return responder(res, 200, {
      modo: MODO,
      uptimeSegundos: Math.round(process.uptime()),
      memoriaMB: Math.round(mem.rss / 1024 / 1024),
      heapUsadoMB: Math.round(mem.heapUsed / 1024 / 1024),
      atrasoEventLoopMs,
      ...metricas,
    });
  }

  return responder(res, 404, { erro: 'rota não encontrada' });
}

http
  .createServer((req, res) => {
    rotear(req, res).catch((erro) => {
      metricas.erros++;
      responder(res, 500, { erro: erro.message });
    });
  })
  .listen(PORTA, () => {
    console.log(`API da aula rodando em http://localhost:${PORTA}  (modo: ${MODO})`);
  });
