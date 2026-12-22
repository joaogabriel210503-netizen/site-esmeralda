// Teste do worker.js. Rodar com: node worker.test.mjs
import assert from 'node:assert/strict';
import worker from './worker.js';

const TOTAL = 100000;
const arquivo = Uint8Array.from({ length: TOTAL }, (_, i) => i % 251);

// Corpo em pedaços de tamanho quebrado, para as faixas cruzarem a divisa dos pedaços
function corpo() {
  let posicao = 0;
  return new ReadableStream({
    pull(controle) {
      if (posicao >= TOTAL) return controle.close();
      controle.enqueue(arquivo.slice(posicao, posicao + 7919));
      posicao += 7919;
    },
  });
}

const env = {
  ASSETS: {
    fetch: async (pedido) => {
      const caminho = new URL(pedido.url).pathname;
      if (caminho.endsWith('/nao-existe.mp4')) return new Response('nada', { status: 404 });
      // Sem Content-Length: nos assets de verdade o cabeçalho não chega ao Worker (foi o que escondeu o tamanho no wrangler dev)
      const cabecalhos = { 'Content-Type': 'video/mp4', ETag: '"abc"', 'Cache-Control': 'public, max-age=86400' };
      // Os assets de hoje ignoram o Range e mandam tudo (200); os outros casos são o que eles poderiam passar a mandar
      if (caminho.endsWith('/comprimido.mp4')) return new Response(corpo(), { status: 200, headers: { ...cabecalhos, 'Content-Encoding': 'gzip' } });
      if (caminho.endsWith('/ja-206.mp4')) return new Response(arquivo.slice(0, 2), { status: 206, headers: { ...cabecalhos, 'Content-Range': `bytes 0-1/${TOTAL}` } });
      // Como os assets de verdade: HEAD volta com os cabeçalhos e sem corpo
      return new Response(pedido.method === 'HEAD' ? null : corpo(), { status: 200, headers: cabecalhos });
    },
  },
};

async function pedir(cabecalhos, { metodo = 'GET', caminho = '/videos/a.mp4' } = {}) {
  const resposta = await worker.fetch(new Request(`https://exemplo.test${caminho}`, { method: metodo, headers: cabecalhos }), env);
  return { resposta, bytes: new Uint8Array(await resposta.arrayBuffer()) };
}

async function esperarFaixa(faixa, inicio, fim) {
  const { resposta, bytes } = await pedir({ Range: faixa });
  assert.equal(resposta.status, 206, faixa);
  assert.equal(resposta.headers.get('Content-Range'), `bytes ${inicio}-${fim}/${TOTAL}`, faixa);
  assert.equal(resposta.headers.get('Accept-Ranges'), 'bytes', faixa);
  assert.equal(resposta.headers.get('Content-Type'), 'video/mp4', faixa);
  assert.equal(resposta.headers.get('ETag'), '"abc"', faixa);
  assert.deepEqual(bytes, arquivo.slice(inicio, fim + 1), faixa);
}

// Sem Range: arquivo inteiro, do jeito que os assets mandaram
{
  const { resposta, bytes } = await pedir({});
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get('Content-Range'), null);
  assert.deepEqual(bytes, arquivo);
}

// A sondagem do Safari e do iPhone
await esperarFaixa('bytes=0-1', 0, 1);
// No meio, cruzando vários pedaços
await esperarFaixa('bytes=1000-30000', 1000, 30000);
// Começa e termina dentro do mesmo pedaço, longe do início
await esperarFaixa('bytes=8000-8100', 8000, 8100);
// Até o fim do arquivo
await esperarFaixa('bytes=99000-', 99000, TOTAL - 1);
await esperarFaixa('bytes=0-', 0, TOTAL - 1);
// Os últimos bytes
await esperarFaixa('bytes=-100', TOTAL - 100, TOTAL - 1);
await esperarFaixa('bytes=-500000', 0, TOTAL - 1);
// Fim além do arquivo: vai até o último byte
await esperarFaixa('bytes=99990-999999', 99990, TOTAL - 1);
// Último byte
await esperarFaixa(`bytes=${TOTAL - 1}-${TOTAL - 1}`, TOTAL - 1, TOTAL - 1);

// Fora do arquivo: 416
for (const faixa of [`bytes=${TOTAL}-`, 'bytes=200000-300000', 'bytes=-0', 'bytes=50-10']) {
  const { resposta, bytes } = await pedir({ Range: faixa });
  assert.equal(resposta.status, 416, faixa);
  assert.equal(resposta.headers.get('Content-Range'), `bytes */${TOTAL}`, faixa);
  assert.equal(bytes.length, 0, faixa);
}

// Faixa que não dá para atender (outra unidade, várias faixas, lixo): arquivo inteiro
for (const faixa of ['items=0-1', 'bytes=0-1,5-6', 'bytes=abc', 'bytes=-']) {
  const { resposta, bytes } = await pedir({ Range: faixa });
  assert.equal(resposta.status, 200, faixa);
  assert.deepEqual(bytes, arquivo, faixa);
}

// If-Range: com o mesmo ETag corta; com outro ETag ou com data, o arquivo mudou e vai inteiro
{
  const igual = await pedir({ Range: 'bytes=0-1', 'If-Range': '"abc"' });
  assert.equal(igual.resposta.status, 206);
  assert.deepEqual(igual.bytes, arquivo.slice(0, 2));
  for (const validador of ['"outro"', 'Wed, 21 Oct 2026 07:28:00 GMT']) {
    const mudou = await pedir({ Range: 'bytes=0-1', 'If-Range': validador });
    assert.equal(mudou.resposta.status, 200, validador);
    assert.deepEqual(mudou.bytes, arquivo, validador);
  }
}

// HEAD segue como veio: sem corte e sem corpo
{
  const { resposta, bytes } = await pedir({ Range: 'bytes=0-1' }, { metodo: 'HEAD' });
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get('Content-Range'), null);
  assert.equal(bytes.length, 0);
}

// 404, arquivo comprimido e 206 que os assets já mandem passam como vieram
for (const [caminho, status] of [['/videos/nao-existe.mp4', 404], ['/videos/comprimido.mp4', 200], ['/videos/ja-206.mp4', 206]]) {
  const { resposta } = await pedir({ Range: 'bytes=0-1' }, { caminho });
  assert.equal(resposta.status, status, caminho);
  assert.equal(resposta.headers.get('Content-Range'), caminho.endsWith('ja-206.mp4') ? `bytes 0-1/${TOTAL}` : null, caminho);
}

console.log('worker.js: todos os testes passaram');
