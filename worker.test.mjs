// Teste do worker.js. Rodar com: node worker.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import worker from './worker.js';

// O Node não tem FixedLengthStream (é do runtime do Workers). Este imita o que importa aqui: só passam os bytes combinados, nem mais nem menos
globalThis.FixedLengthStream = class {
  constructor(tamanho) {
    let passaram = 0;
    const { readable, writable } = new TransformStream({
      transform(pedaco, controle) {
        passaram += pedaco.byteLength;
        if (passaram > tamanho) throw new TypeError(`bytes demais: passou de ${tamanho}`);
        controle.enqueue(pedaco);
      },
      flush() {
        if (passaram !== tamanho) throw new TypeError(`bytes de menos: ${passaram} de ${tamanho}`);
      },
    });
    this.readable = readable;
    this.writable = writable;
  }
};

// O que o Worker pede ao runtime para terminar depois de devolver a resposta
const pendentes = [];
const ctx = { waitUntil: (promessa) => pendentes.push(promessa) };

// Roda `tarefa` guardando os console.warn do Worker em vez de imprimir
async function capturandoAvisos(tarefa) {
  const avisos = [];
  const original = console.warn;
  console.warn = (mensagem) => avisos.push(mensagem);
  try {
    await tarefa();
  } finally {
    console.warn = original;
  }
  return avisos;
}

// Falha em vez de esperar para sempre, que é o que uma resposta que nunca fecha faria
function emAte(ms, promessa) {
  let relogio;
  const prazo = new Promise((_, rejeitar) => {
    relogio = setTimeout(() => rejeitar(new Error(`sem resposta em ${ms} ms`)), ms);
  });
  return Promise.race([promessa, prazo]).finally(() => clearTimeout(relogio));
}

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

// Os vídeos deste bloco (a.mp4 e outros) não estão na lista TAMANHOS do worker.js: o Worker lê o arquivo inteiro, como antes da lista
async function pedir(cabecalhos, { metodo = 'GET', caminho = '/videos/a.mp4', ambiente = env } = {}) {
  const resposta = await worker.fetch(new Request(`https://exemplo.test${caminho}`, { method: metodo, headers: cabecalhos }), ambiente, ctx);
  try {
    return { resposta, bytes: new Uint8Array(await resposta.arrayBuffer()) };
  } finally {
    await Promise.all(pendentes.splice(0));
  }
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

// Os vídeos de verdade de site/videos/: o corpo é gerado na hora, com o tamanho do arquivo, para conferir a lista TAMANHOS do worker.js
const PEDACO = 65536;
const pasta = new URL('./site/videos/', import.meta.url);
const videos = readdirSync(pasta).filter((nome) => nome.endsWith('.mp4'));
assert.ok(videos.length > 0, 'site/videos/ sem nenhum .mp4');

const byteEm = (posicao) => posicao % 251;

// `estado` anota quanto o Worker leu do arquivo e se cancelou a leitura; `falharApos` faz a origem dar erro depois desses bytes
function ambienteDoVideo(nome, tamanho, estado, falharApos = Infinity) {
  return {
    ASSETS: {
      fetch: async (pedido) => {
        if (new URL(pedido.url).pathname !== `/videos/${nome}`) return new Response('nada', { status: 404 });
        let posicao = 0;
        const origem = new ReadableStream({
          pull(controle) {
            if (posicao >= falharApos) return controle.error(new Error('origem caiu'));
            if (posicao >= tamanho) return controle.close();
            const pedaco = new Uint8Array(Math.min(PEDACO, tamanho - posicao));
            for (let i = 0; i < pedaco.length; i++) pedaco[i] = byteEm(posicao + i);
            posicao += pedaco.length;
            estado.lidos = posicao;
            controle.enqueue(pedaco);
          },
          cancel() {
            estado.cancelado = true;
          },
        });
        return new Response(origem, { status: 200, headers: { 'Content-Type': 'video/mp4', ETag: '"video"' } });
      },
    },
  };
}

// `tamanhoReal` só difere do tamanho do arquivo de site/videos/ quando o teste quer simular a lista desatualizada
async function pedirVideo(nome, faixa, { extras = {}, tamanhoReal = statSync(new URL(nome, pasta)).size, falharApos } = {}) {
  const estado = { lidos: 0, cancelado: false };
  const pedido = await pedir({ Range: faixa, ...extras }, { caminho: `/videos/${nome}`, ambiente: ambienteDoVideo(nome, tamanhoReal, estado, falharApos) });
  return { ...pedido, estado };
}

for (const nome of videos) {
  const tamanho = statSync(new URL(nome, pasta)).size;
  const quanto = (inicio, fim) => Uint8Array.from({ length: fim - inicio + 1 }, (_, i) => byteEm(inicio + i));

  // Faixas que começam no 0 saem direto do fluxo: a sondagem 0-1 lê só o começo e cancela a origem
  for (const fim of [1, PEDACO - 1, PEDACO, 70000]) {
    const { resposta, bytes, estado } = await pedirVideo(nome, `bytes=0-${fim}`);
    assert.equal(resposta.status, 206, `${nome} 0-${fim}`);
    assert.equal(resposta.headers.get('Content-Range'), `bytes 0-${fim}/${tamanho}`, `${nome}: confira o tamanho na lista TAMANHOS do worker.js`);
    assert.equal(resposta.headers.get('Accept-Ranges'), 'bytes', nome);
    assert.equal(resposta.headers.get('ETag'), '"video"', nome);
    assert.deepEqual(bytes, quanto(0, fim), `${nome} 0-${fim}`);
    assert.ok(estado.cancelado && estado.lidos <= fim + 1 + 2 * PEDACO, `${nome} 0-${fim}: leu ${estado.lidos} de ${tamanho} bytes (vídeo fora da lista TAMANHOS do worker.js?)`);
  }

  // O arquivo inteiro (bytes=0-, o último byte dito ou os últimos bytes que são o arquivo todo) e fim além do arquivo
  for (const faixa of ['bytes=0-', `bytes=0-${tamanho - 1}`, `bytes=-${tamanho}`, `bytes=0-${tamanho * 2}`]) {
    const { resposta, bytes } = await pedirVideo(nome, faixa);
    assert.equal(resposta.status, 206, `${nome} ${faixa}`);
    assert.equal(resposta.headers.get('Content-Range'), `bytes 0-${tamanho - 1}/${tamanho}`, `${nome} ${faixa}`);
    assert.equal(bytes.length, tamanho, `${nome} ${faixa}`);
    assert.ok(bytes.every((valor, i) => valor === byteEm(i)), `${nome} ${faixa}: bytes diferentes do arquivo`);
  }

  // Faixa em outro ponto do arquivo: o Worker lê o arquivo inteiro, como antes da lista
  for (const [faixa, inicio, fim] of [['bytes=1000000-1000099', 1000000, 1000099], [`bytes=${tamanho - 100}-`, tamanho - 100, tamanho - 1], ['bytes=-100', tamanho - 100, tamanho - 1]]) {
    const { resposta, bytes } = await pedirVideo(nome, faixa);
    assert.equal(resposta.status, 206, `${nome} ${faixa}`);
    assert.equal(resposta.headers.get('Content-Range'), `bytes ${inicio}-${fim}/${tamanho}`, `${nome} ${faixa}`);
    assert.deepEqual(bytes, quanto(inicio, fim), `${nome} ${faixa}`);
  }

  // Fora do arquivo: 416
  {
    const { resposta } = await pedirVideo(nome, `bytes=${tamanho}-`);
    assert.equal(resposta.status, 416, nome);
    assert.equal(resposta.headers.get('Content-Range'), `bytes */${tamanho}`, nome);
  }

  // If-Range: o caminho rápido não confere ETag e fica de fora; com o ETag certo corta, com outro vai o arquivo inteiro
  {
    const igual = await pedirVideo(nome, 'bytes=0-1', { extras: { 'If-Range': '"video"' } });
    assert.equal(igual.resposta.status, 206, nome);
    assert.deepEqual(igual.bytes, quanto(0, 1), nome);
    const mudou = await pedirVideo(nome, 'bytes=0-1', { extras: { 'If-Range': '"outro"' } });
    assert.equal(mudou.resposta.status, 200, nome);
    assert.equal(mudou.bytes.length, tamanho, nome);
  }

  // O visitante fecha o pedido no meio (pausa, pula, sai da página): a origem é cancelada e o Worker para de ler o arquivo
  {
    const estado = { lidos: 0, cancelado: false };
    const visitante = new AbortController();
    const avisos = await capturandoAvisos(async () => {
      const resposta = await worker.fetch(new Request(`https://exemplo.test/videos/${nome}`, { headers: { Range: 'bytes=0-' }, signal: visitante.signal }), ambienteDoVideo(nome, tamanho, estado), ctx);
      assert.equal(pendentes.length, 1, `${nome}: a cópia do corpo precisa ficar em ctx.waitUntil, senão o runtime pode encerrá-la com a resposta`);
      const leitor = resposta.body.getReader();
      await leitor.read();
      visitante.abort(); // no runtime de verdade, o pedido avisa que o visitante saiu antes de a resposta ser cancelada
      await leitor.cancel();
      await Promise.all(pendentes.splice(0));
    });
    assert.ok(estado.cancelado, `${nome}: a origem não foi cancelada`);
    assert.ok(estado.lidos < tamanho, `${nome}: leu o arquivo todo depois de o visitante sair`);
    assert.deepEqual(avisos, [], `${nome}: o visitante sair não é falha, não pode gerar aviso`);
  }

  // A origem dá erro no meio: a resposta falha e deixa um aviso, em vez de ficar aberta esperando bytes que não vêm
  for (const faixa of ['bytes=0-70000', 'bytes=0-']) {
    const avisos = await capturandoAvisos(() => assert.rejects(emAte(2000, pedirVideo(nome, faixa, { falharApos: PEDACO })), /origem caiu/, `${nome} ${faixa}`));
    assert.equal(avisos.length, 1, `${nome} ${faixa}`);
  }

  // Lista TAMANHOS desatualizada (o arquivo ficou maior ou menor): o pedido falha em vez de entregar vídeo cortado em silêncio
  // (no runtime de verdade o Workers também registra "Uncaught TypeError: FixedLengthStream ..." no log e derruba o pedido)
  for (const diferenca of [-1000, 1000]) {
    await capturandoAvisos(() => assert.rejects(pedirVideo(nome, 'bytes=0-', { tamanhoReal: tamanho + diferenca }), TypeError, `${nome} ${diferenca}`));
  }
}

console.log('worker.js: todos os testes passaram');
