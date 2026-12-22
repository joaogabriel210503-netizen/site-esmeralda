// Só /videos/* passa por este Worker (assets.run_worker_first no wrangler.jsonc).
// Os assets da Cloudflare ignoram o cabeçalho Range e mandam o arquivo inteiro (200), e o iPhone e o Safari
// só tocam MP4 se o servidor responder 206. Aqui o pedaço pedido é cortado do arquivo inteiro.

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

export default {
  async fetch(request, env) {
    const resposta = await env.ASSETS.fetch(request);
    // Só o arquivo inteiro e sem compressão pode ser cortado; sem Range, HEAD, 404, 304 ou um 206 que os assets passem a mandar seguem como vieram
    if (request.method !== 'GET' || !request.headers.has('Range') || resposta.status !== 200 || resposta.headers.has('Content-Encoding')) return resposta;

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
