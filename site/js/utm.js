/* UTMs da página nos links do WhatsApp: um utilitário só.
   No carregamento, passa nos links wa.me do HTML; o site.js passa por ele os links que cria depois (Ver valor, favoritos, pop-up e tamanho).
   Sem UTM na URL da página, os links ficam como estão. */

const comUtm = (() => {
  const CHAVES = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];
  const TAMANHO_MAXIMO = 150; // valor vindo da URL: corta o que passar disso

  // Junta os UTMs ao fim do endereço, sem mexer no que ele já tem (o text=) e sem repetir um UTM que já esteja lá.
  function anexarUtm(endereco, utms) {
    if (!utms.length || !endereco.startsWith('https://wa.me/')) return endereco;
    const fimDaConsulta = endereco.includes('#') ? endereco.indexOf('#') : endereco.length;
    const semFragmento = endereco.slice(0, fimDaConsulta);
    const existentes = new URLSearchParams(semFragmento.split('?')[1] || '');
    let novos;
    try {
      novos = utms.filter(([chave]) => !existentes.has(chave)).map(([chave, valor]) => chave + '=' + encodeURIComponent(valor));
    } catch (erro) {
      return endereco; // valor que não vira URL (URIError): o link segue sem UTM, e um UTM nunca derruba o site
    }
    if (!novos.length) return endereco;
    return semFragmento + (semFragmento.includes('?') ? '&' : '?') + novos.join('&') + endereco.slice(fimDaConsulta);
  }

  // Autoconferência: o text= continua igual, só wa.me recebe UTM, nada se repete e sem UTM nada muda.
  console.assert(anexarUtm('https://wa.me/1?text=Oi%2C%20tudo%3F', [['utm_source', 'insta gram']]) === 'https://wa.me/1?text=Oi%2C%20tudo%3F&utm_source=insta%20gram', 'UTM não entrou certo no link do WhatsApp');
  console.assert(anexarUtm('https://www.instagram.com/esmeraldaamodafitness/', [['utm_source', 'x']]) === 'https://www.instagram.com/esmeraldaamodafitness/', 'UTM entrou num link que não é do WhatsApp');
  console.assert(anexarUtm('https://wa.me/1?text=a&utm_source=b', [['utm_source', 'c']]) === 'https://wa.me/1?text=a&utm_source=b', 'UTM repetido no link');
  console.assert(anexarUtm('https://wa.me/1?text=a', []) === 'https://wa.me/1?text=a', 'sem UTM, o link mudou');
  console.assert(anexarUtm('https://wa.me/1?text=a', [['utm_source', 'x\uD83D']]) === 'https://wa.me/1?text=a', 'UTM com meio emoji quebrou o link');

  const daPagina = new URLSearchParams(window.location.search);
  // Corta por caractere (ponto de código), não por unidade UTF-16: um emoji no limite não fica partido ao meio
  const utms = CHAVES.filter((chave) => daPagina.get(chave)).map((chave) => [chave, Array.from(daPagina.get(chave)).slice(0, TAMANHO_MAXIMO).join('')]);

  return (endereco) => anexarUtm(endereco, utms);
})();

document.querySelectorAll('a[href^="https://wa.me/"]').forEach((link) => {
  link.setAttribute('href', comUtm(link.getAttribute('href')));
});
