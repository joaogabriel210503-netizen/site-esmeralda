// Só /videos/* passa por este Worker (assets.run_worker_first no wrangler.jsonc).
// Os assets da Cloudflare ignoram o cabeçalho Range e mandam o arquivo inteiro (200), e o iPhone e o Safari
// só tocam MP4 se o servidor responder 206. Aqui o pedaço pedido é cortado do arquivo inteiro.

// Tamanho em bytes de cada vídeo de site/videos/. Faixa que começa no byte 0 (a sondagem `bytes=0-1` do Safari e o `bytes=0-` que baixa tudo)
// de um vídeo desta lista sai direto do fluxo, sem ler o arquivo para descobrir o tamanho, o que custava de 3 a 22 ms de CPU por pedido (o plano Free dá 10 ms).
// Trocou ou acrescentou um vídeo? Atualize aqui e rode `node worker.test.mjs`, que confere com site/videos/. Fora da lista, ou com a faixa em outro ponto, o Worker lê o arquivo inteiro.
// shortcut: tamanhos escritos à mão, trocar por R2 se os vídeos mudarem com frequência
const TAMANHOS = {
  '/videos/marcos.mp4': 5780816,
  '/videos/ravena.mp4': 7057735,
};

const PEDIDO_DE_FAIXA = /^bytes=(\d*)-(\d*)$/;

// Devolve [inicio, fim] (fim incluso), 'invalida' (416) ou null (sem faixa que dê para atender: manda o arquivo inteiro)
function lerFaixa(cabecalho, total) {
  const achou = PEDIDO_DE_FAIXA.exec(cabecalho.trim());
  if (!achou || (achou[1] === '' && achou[2] === '')) return null;
  if (achou[1] === '') { // bytes=-N: os últimos N bytes
    const ultimos = Number(achou[2]);
    return ultimos === 0 ? 'invalida' : [Math.max(total - ultimos, 0), total - 1];
  }
  const inicio = Number(achou[1]);
  const fim = achou[2] === '' ? total - 1 : Math.min(Number(achou[2]), total - 1);
  return inicio >= total || inicio > fim ? 'invalida' : [inicio, fim];
}

// Copia só os `quantos` primeiros bytes de `origem` para `destino` e para de ler a origem ao chegar neles
async function copiarComeco(origem, destino, quantos) {
  const leitor = origem.getReader();
  const escritor = destino.getWriter();
  try {
    let faltam = quantos;
    while (faltam > 0) {
      const { done, value } = await leitor.read();
      if (done) break;
      const parte = value.subarray(0, faltam);
      faltam -= parte.length;
      await escritor.write(parte);
    }
    await escritor.close(); // aqui o FixedLengthStream confere se passaram os bytes combinados
  } catch (erro) {
    await escritor.abort(erro); // a resposta falha em vez de ficar esperando bytes que não vêm
    throw erro;
  } finally {
    leitor.cancel().catch(() => {}); // melhor esforço: se a origem já acabou ou deu erro, não há o que cancelar
  }
}

// Responde 206 com os `quantos` primeiros bytes do vídeo, sem ler o arquivo inteiro.
// O FixedLengthStream dá o Content-Length, que um ReadableStream comum não dá (iria em pedaços, sem tamanho)
function responderDoComeco(resposta, quantos, total, ctx, sinal) {
  const cabecalhos = new Headers(resposta.headers);
  cabecalhos.set('Accept-Ranges', 'bytes');
  cabecalhos.set('Content-Range', `bytes 0-${quantos - 1}/${total}`);
  const { readable, writable } = new FixedLengthStream(quantos);
  // O arquivo inteiro passa de um lado ao outro dentro do runtime, sem rodar JavaScript a cada pedaço; só o começo do arquivo precisa do laço
  const copia = quantos === total ? resposta.body.pipeTo(writable) : copiarComeco(resposta.body, writable, quantos);
  // Pausar, pular ou fechar a página no meio também rejeita aqui; isso é normal e só vira aviso se o visitante ainda estava lá
  ctx.waitUntil(copia.catch((erro) => {
    if (!sinal.aborted) console.warn(`vídeo: cópia dos primeiros ${quantos} bytes interrompida: ${erro}`);
  }));
  return new Response(readable, { status: 206, headers: cabecalhos });
}

export default {
  async fetch(request, env, ctx) {
    const resposta = await env.ASSETS.fetch(request);
    // Só o arquivo inteiro e sem compressão pode ser cortado; sem Range, HEAD, 404, 304 ou um 206 que os assets passem a mandar seguem como vieram
    if (request.method !== 'GET' || !request.headers.has('Range') || resposta.status !== 200 || resposta.headers.has('Content-Encoding')) return resposta;

    // Vídeo da lista e faixa que começa no byte 0: sai direto do fluxo. Com If-Range, o caminho abaixo confere o ETag
    const tamanhoFixo = TAMANHOS[new URL(request.url).pathname];
    if (tamanhoFixo !== undefined && !request.headers.has('If-Range')) {
      const faixaFixa = lerFaixa(request.headers.get('Range'), tamanhoFixo);
      if (Array.isArray(faixaFixa) && faixaFixa[0] === 0) return responderDoComeco(resposta, faixaFixa[1] + 1, tamanhoFixo, ctx, request.signal);
    }

    // O tamanho não vem no Content-Length dos assets, então sai do próprio arquivo
    // shortcut: o vídeo inteiro vai para a memória para ser cortado (7 MB por pedido, o isolate tem 128 MB), trocar por R2 se os vídeos crescerem
    const arquivo = await resposta.blob();
    const total = arquivo.size;
    // If-Range com outro ETag: o arquivo mudou desde o pedaço que o navegador guardou, então vai inteiro
    const arquivoMudou = request.headers.has('If-Range') && request.headers.get('If-Range') !== resposta.headers.get('ETag');
    const faixa = arquivoMudou ? null : lerFaixa(request.headers.get('Range'), total);
    if (!faixa) return new Response(arquivo, { status: 200, headers: resposta.headers });

    const cabecalhos = new Headers(resposta.headers);
    cabecalhos.set('Accept-Ranges', 'bytes');
    if (faixa === 'invalida') {
      cabecalhos.set('Content-Range', `bytes */${total}`);
      return new Response(null, { status: 416, headers: cabecalhos });
    }
    const [inicio, fim] = faixa;
    cabecalhos.set('Content-Range', `bytes ${inicio}-${fim}/${total}`);
    return new Response(arquivo.slice(inicio, fim + 1), { status: 206, headers: cabecalhos });
  },
};
