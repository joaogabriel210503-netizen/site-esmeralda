/* Esmeralda Moda Fitness: comportamento do site, em JavaScript puro.
   As peças vêm do catalogo.js e todo link do WhatsApp passa pelo utm.js (comUtm). */

(() => {
  'use strict';

  /* ===== WhatsApp: todo link sai de linkWhatsApp ===== */

  const WHATSAPP = '5575998604671';
  const MENSAGEM_GERAL = 'Oi, Esmeralda! Vim pelo site e quero ver as peças e os valores. Pode me ajudar?';
  const MENSAGEM_TAMANHO = 'Oi, Esmeralda! Vim pelo site e estou em dúvida entre dois tamanhos. Pode me ajudar?';

  function enderecoWhatsApp(mensagem) {
    const texto = encodeURIComponent(mensagem).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    return 'https://wa.me/' + WHATSAPP + '?text=' + texto;
  }

  function linkWhatsApp(mensagem) {
    const endereco = enderecoWhatsApp(mensagem);
    return typeof comUtm === 'function' ? comUtm(endereco) : endereco; // sem o utm.js, o link sai sem UTM
  }

  function linkDaPeca(id) {
    return window.location.origin + '/pecas/#' + id;
  }

  function mensagemPeca(peca) {
    return 'Oi, Esmeralda! Vim pelo site e quero essa peça:\n' + peca.nome + '\n' + linkDaPeca(peca.id) + '\nPode me passar o valor e os tamanhos?';
  }

  function mensagemFavoritos(pecas) {
    const lista = pecas.map((p) => p.nome + ': ' + linkDaPeca(p.id)).join('\n');
    return 'Oi, Esmeralda! Montei minha lista de favoritos no site e quero ver os valores:\n\n' + lista + '\n\nPode me ajudar?';
  }

  function mensagemOfertas(nome, interesse) {
    return 'Oi, Esmeralda! Vim pelo site e quero receber as novidades e ofertas.\nNome: ' + nome + '\nInteresse: ' + interesse;
  }

  function abrirNovaAba(endereco) {
    const aba = window.open(endereco, '_blank');
    if (aba) aba.opener = null;
    else window.location.href = endereco; // pop-up bloqueado: abre na mesma aba
  }

  /* ===== Navegador ===== */

  const CHAVE_FAVORITOS = 'esmeralda-favoritos';
  const CHAVE_OFERTAS = 'esmeralda-ofertas-vista';
  const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;
  const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function lerGuardado(chave) {
    try { return window.localStorage.getItem(chave); }
    catch (erro) { return null; } // sem localStorage (modo privado ou bloqueado): o site segue sem lembrar
  }

  function guardar(chave, valor) {
    try { window.localStorage.setItem(chave, valor); }
    catch (erro) { /* sem localStorage: a escolha vale só nesta visita */ }
  }

  function normalizar(texto) {
    return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function paraSlug(texto) {
    return normalizar(texto).replace(/\s+/g, '-');
  }

  function movimentoReduzido() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function comportamentoDaRolagem() {
    return movimentoReduzido() ? 'auto' : 'smooth';
  }

  function pecaPorId(id) {
    return PECAS.find((p) => p.id === id);
  }

  function clonar(idModelo) {
    return document.getElementById(idModelo).content.firstElementChild.cloneNode(true);
  }

  // Autoconferência: o link geral sai igual ao do HTML, a busca ignora acentos e o endereço dos filtros não muda.
  console.assert(enderecoWhatsApp(MENSAGEM_GERAL) === 'https://wa.me/5575998604671?text=Oi%2C%20Esmeralda%21%20Vim%20pelo%20site%20e%20quero%20ver%20as%20pe%C3%A7as%20e%20os%20valores.%20Pode%20me%20ajudar%3F', 'link geral do WhatsApp mudou');
  console.assert(normalizar(' Macacão ') === 'macacao', 'busca sem acento quebrou');
  console.assert(paraSlug('Terceira peça') === 'terceira-peca' && paraSlug('Escolhas da casa') === 'escolhas-da-casa', 'endereço dos filtros mudou');

  /* ===== Fotos ===== */

  const LARGURAS = [240, 360];
  // Largura que a foto ocupa em cada lista, pelas medidas do CSS (margens, vãos e colunas de cada tela)
  const TAMANHOS = {
    vitrine: '(min-width: 1296px) 282px, (min-width: 1024px) calc((100vw - 168px) / 4), (min-width: 768px) calc((100vw - 96px) / 2.6), calc(66vw - 32px)',
    grade: '(min-width: 1296px) 282px, (min-width: 1024px) calc((100vw - 452px) / 3), (min-width: 768px) calc((100vw - 112px) / 3), calc(50vw - 30px)',
    busca: '36px',
    favorito: '64px',
  };

  function preencherFoto(img, foto, tamanhos) {
    const larguras = LARGURAS.filter((largura) => largura < foto.largura).concat(foto.largura);
    const endereco = (largura) => '/img/' + foto.arquivo + '-' + largura + '.webp';
    img.width = foto.largura;
    img.height = foto.altura;
    img.sizes = tamanhos;
    img.srcset = larguras.map((largura) => endereco(largura) + ' ' + largura + 'w').join(', ');
    img.src = endereco(foto.largura);
    if (foto.posicao) img.style.objectPosition = foto.posicao;
  }

  /* ===== Estado ===== */

  let favoritos = [];
  let janelaAberta = null; // 'favoritos', 'guia' ou 'ofertas'
  let abridor = null;
  let catalogo = null; // só existe na página de peças
  let timerAviso = null;
  let timerOfertas = null;

  const botaoMenu = document.getElementById('menu-botao');
  const painelMenu = document.getElementById('menu-painel');
  const formBusca = document.querySelector('[data-busca]');
  const campoBusca = document.getElementById('busca-campo');
  const listaBusca = document.getElementById('busca-lista');

  /* ===== Card de peça ===== */

  function criarCard(peca, lista, opcoes) {
    const item = clonar('modelo-peca');
    const foto = item.querySelector('.site-peca__foto');
    const [img1, img2] = foto.querySelectorAll('img');
    const idNome = 'nome-' + lista + '-' + peca.id;
    const tamanhos = lista === 'grade' ? TAMANHOS.grade : TAMANHOS.vitrine;

    if (peca.fotos.length) {
      if (opcoes.carregarJa) img1.loading = 'eager';
      if (opcoes.prioridade) img1.fetchPriority = 'high'; // candidata a maior imagem da primeira tela (LCP)
      preencherFoto(img1, peca.fotos[0], tamanhos);
      img1.alt = peca.nome;
      foto.querySelector('.es-vaga').remove();
    } else {
      img1.remove();
    }
    if (peca.fotos.length > 1) preencherFoto(img2, peca.fotos[1], tamanhos);
    else img2.remove();
    foto.classList.toggle('site-peca__foto--uma', peca.fotos.length <= 1);

    const coracao = foto.querySelector('.site-coracao');
    coracao.dataset.favorito = peca.id;
    coracao.setAttribute('aria-describedby', idNome);
    coracao.addEventListener('click', () => alternarFavorito(peca.id));
    marcarCoracao(coracao);

    let nome = item.querySelector('.site-peca__nome');
    if (opcoes.titulo === 'h2') {
      const h2 = document.createElement('h2');
      h2.className = nome.className;
      nome.replaceWith(h2);
      nome = h2;
    }
    nome.id = idNome;
    nome.textContent = peca.nome;

    const valor = item.querySelector('.site-peca__valor');
    valor.href = linkWhatsApp(mensagemPeca(peca));
    valor.title = 'Ver o valor de ' + peca.nome + ' no WhatsApp';

    if (lista === 'grade') {
      item.id = 'peca-' + peca.id;
      item.tabIndex = -1;
    }
    item.querySelector('.site-peca').classList.toggle('site-peca--destaque', !!opcoes.destaque);
    return item;
  }

  /* ===== Favoritos: guardados neste navegador, sem cadastro ===== */

  function lerFavoritos() {
    try {
      const lista = JSON.parse(lerGuardado(CHAVE_FAVORITOS) || '[]');
      return Array.isArray(lista) ? lista.filter((id, i) => pecaPorId(id) && lista.indexOf(id) === i) : [];
    } catch (erro) {
      return []; // valor estragado no navegador: a lista recomeça vazia
    }
  }

  function marcarCoracao(botao) {
    const favorita = favoritos.includes(botao.dataset.favorito);
    botao.setAttribute('aria-label', favorita ? 'Tirar dos favoritos' : 'Favoritar');
    botao.classList.toggle('site-coracao--marcado', favorita);
    botao.querySelector('path').setAttribute('fill', favorita ? 'currentColor' : 'none');
  }

  function atualizarFavoritos() {
    document.querySelectorAll('[data-favorito]').forEach(marcarCoracao);
    const contador = document.querySelector('.site-favoritos .site-contador');
    contador.textContent = String(favoritos.length);
    contador.hidden = !favoritos.length;
    if (janelaAberta === 'favoritos') renderizarFavoritos();
  }

  function salvarFavoritos(lista) {
    favoritos = lista;
    guardar(CHAVE_FAVORITOS, JSON.stringify(favoritos));
    atualizarFavoritos();
  }

  function alternarFavorito(id) {
    const marcada = favoritos.includes(id);
    salvarFavoritos(marcada ? favoritos.filter((x) => x !== id) : favoritos.concat(id));
    mostrarAviso(marcada ? 'Tirada dos favoritos.' : 'Guardada nos favoritos.');
  }

  function mostrarAviso(texto) {
    const caixa = document.querySelector('.site-aviso__caixa');
    caixa.hidden = false;
    caixa.querySelector('[data-aviso-texto]').textContent = texto;
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => { caixa.hidden = true; }, 5000);
  }

  function criarFavorito(peca) {
    const item = clonar('modelo-favorito');
    const img = item.querySelector('img');
    if (peca.fotos.length) {
      preencherFoto(img, peca.fotos[0], TAMANHOS.favorito);
      item.querySelector('.es-vaga').remove();
    } else {
      img.remove();
    }
    const nome = item.querySelector('.site-fav__nome');
    nome.href = '/pecas/#' + peca.id;
    nome.textContent = peca.nome;
    const tirar = item.querySelector('button');
    tirar.querySelector('.site-oculto').textContent = ': ' + peca.nome;
    tirar.addEventListener('click', () => {
      salvarFavoritos(favoritos.filter((x) => x !== peca.id));
      document.getElementById('janela-favoritos').focus();
    });
    return item;
  }

  function renderizarFavoritos() {
    const janela = document.getElementById('janela-favoritos');
    const salvas = favoritos.map(pecaPorId);
    janela.querySelectorAll('[data-favoritos-cheio]').forEach((parte) => { parte.hidden = !salvas.length; });
    janela.querySelector('[data-favoritos-vazio]').hidden = salvas.length > 0;
    janela.querySelector('[data-favoritos-contador]').textContent = salvas.length === 1 ? '1 peça guardada' : salvas.length + ' peças guardadas';
    janela.querySelector('[data-favoritos-lista]').replaceChildren(...salvas.map(criarFavorito));
    janela.querySelector('[data-favoritos-whats]').href = linkWhatsApp(mensagemFavoritos(salvas));
  }

  /* ===== Janelas: foco preso dentro, Esc fecha e o foco volta para quem abriu ===== */

  function caixaDaJanela(nome) {
    return document.querySelector('[data-janela="' + nome + '"]');
  }

  function abrirJanela(nome) {
    if (!janelaAberta) abridor = document.activeElement;
    else caixaDaJanela(janelaAberta).hidden = true;
    fecharMenu();
    fecharBusca();
    if (nome === 'favoritos') renderizarFavoritos();
    janelaAberta = nome;
    caixaDaJanela(nome).hidden = false;
    document.getElementById('janela-' + nome).focus();
  }

  function fecharJanela(devolverFoco) {
    if (!janelaAberta) return;
    caixaDaJanela(janelaAberta).hidden = true;
    if (janelaAberta === 'ofertas') limparErrosOfertas();
    janelaAberta = null;
    const quem = abridor;
    abridor = null;
    if (devolverFoco !== false && quem && document.body.contains(quem)) quem.focus();
  }

  function teclaNaJanela(evento) {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      fecharJanela();
      return;
    }
    if (evento.key !== 'Tab') return;
    const dialogo = evento.currentTarget;
    const focaveis = Array.from(dialogo.querySelectorAll(FOCAVEIS)).filter((el) => el.getClientRects().length > 0);
    if (!focaveis.length) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const ativo = document.activeElement;
    if (evento.shiftKey && (ativo === primeiro || ativo === dialogo)) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && ativo === ultimo) {
      evento.preventDefault();
      primeiro.focus();
    }
  }

  function inicializarJanelas() {
    document.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.addEventListener('keydown', teclaNaJanela));
    document.addEventListener('click', (evento) => {
      const abrir = evento.target.closest('[data-abrir]');
      if (abrir) abrirJanela(abrir.dataset.abrir);
      else if (evento.target.closest('[data-fechar]')) fecharJanela();
    });
    document.querySelector('[data-whats-tamanho]').href = linkWhatsApp(MENSAGEM_TAMANHO);
  }

  /* ===== Menu (celular e tablet) ===== */

  function mostrarMenu(aberto) {
    painelMenu.hidden = !aberto;
    botaoMenu.setAttribute('aria-expanded', String(aberto));
    botaoMenu.setAttribute('aria-label', aberto ? 'Fechar' : 'Abrir menu');
    botaoMenu.querySelector('[data-icone="abrir"]').toggleAttribute('hidden', aberto);
    botaoMenu.querySelector('[data-icone="fechar"]').toggleAttribute('hidden', !aberto);
  }

  function fecharMenu() {
    if (!painelMenu.hidden) mostrarMenu(false);
  }

  function inicializarMenu() {
    botaoMenu.addEventListener('click', () => {
      const abrir = painelMenu.hidden;
      if (abrir) fecharBusca();
      mostrarMenu(abrir);
    });
    const fecharComEsc = (evento) => {
      if (evento.key !== 'Escape' || painelMenu.hidden) return;
      evento.preventDefault();
      mostrarMenu(false);
      botaoMenu.focus();
    };
    botaoMenu.addEventListener('keydown', fecharComEsc);
    painelMenu.addEventListener('keydown', fecharComEsc);
    // Toque fora do painel fecha o menu
    document.addEventListener('click', (evento) => {
      if (!painelMenu.hidden && !painelMenu.contains(evento.target) && !botaoMenu.contains(evento.target)) mostrarMenu(false);
    });
  }

  /* ===== Busca: lista suspensa com categorias e peças ===== */

  const chipsDaBusca = Array.from(listaBusca.querySelectorAll('.site-busca__categorias a'));

  function mostrarBusca(aberta) {
    listaBusca.hidden = !aberta;
    campoBusca.setAttribute('aria-expanded', String(aberta));
  }

  function fecharBusca() {
    if (!listaBusca.hidden) mostrarBusca(false);
  }

  function abrirBusca() {
    if (!listaBusca.hidden) return;
    fecharMenu();
    atualizarBusca();
    mostrarBusca(true);
  }

  function resultadosDaBusca() {
    const termo = normalizar(campoBusca.value);
    if (!termo) return { termo, categorias: [], pecas: [] };
    return {
      termo,
      categorias: chipsDaBusca.filter((chip) => normalizar(chip.textContent).includes(termo)),
      pecas: PECAS.filter((p) => normalizar(p.nome).includes(termo)).slice(0, 5),
    };
  }

  function criarItemDaBusca(peca) {
    const item = clonar('modelo-busca-peca');
    item.querySelector('a').href = '/pecas/#' + peca.id;
    const img = item.querySelector('img');
    if (peca.fotos.length) {
      preencherFoto(img, peca.fotos[0], TAMANHOS.busca);
      item.querySelector('span.site-busca__mini').remove();
    } else {
      img.remove();
    }
    item.querySelector('[data-nome]').textContent = peca.nome;
    return item;
  }

  function atualizarBusca() {
    const { termo, categorias, pecas } = resultadosDaBusca();
    const semResultado = !!termo && !categorias.length && !pecas.length;
    const visiveis = !termo || semResultado ? chipsDaBusca : categorias;
    listaBusca.querySelector('.site-busca__dica').hidden = !!termo;
    listaBusca.querySelector('.site-busca__vazio').hidden = !semResultado;
    listaBusca.querySelector('.site-busca__termo').textContent = campoBusca.value;
    const listaPecas = listaBusca.querySelector('.site-busca__pecas');
    listaPecas.replaceChildren(...pecas.map(criarItemDaBusca));
    listaPecas.hidden = !pecas.length;
    chipsDaBusca.forEach((chip) => { chip.parentElement.hidden = !visiveis.includes(chip); });
    listaBusca.querySelector('.site-busca__categorias').hidden = !visiveis.length;
  }

  function teclaNaBusca(evento) {
    if (evento.key === 'Escape' && !listaBusca.hidden) {
      evento.preventDefault();
      mostrarBusca(false);
      campoBusca.focus();
      return;
    }
    if ((evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') || listaBusca.hidden) return;
    const opcoes = Array.from(listaBusca.querySelectorAll('a[href], button')).filter((el) => el.getClientRects().length > 0);
    if (!opcoes.length) return;
    evento.preventDefault();
    const atual = opcoes.indexOf(document.activeElement);
    if (evento.key === 'ArrowDown') (opcoes[atual + 1] || opcoes[0]).focus();
    else if (atual <= 0) campoBusca.focus();
    else opcoes[atual - 1].focus();
  }

  // No celular o campo é estreito e a frase inteira não cabe: o HTML traz o texto curto e, de 768 px para cima, entra o longo (no placeholder e no rótulo, para os dois dizerem o mesmo)
  const buscaLarga = window.matchMedia('(min-width: 768px)');
  const textoCurtoDaBusca = campoBusca.placeholder;

  function ajustarTextoDaBusca() {
    const texto = buscaLarga.matches ? campoBusca.dataset.placeholderLongo : textoCurtoDaBusca;
    campoBusca.placeholder = texto;
    formBusca.querySelector('label').textContent = texto;
  }

  function inicializarBusca() {
    ajustarTextoDaBusca();
    buscaLarga.addEventListener('change', ajustarTextoDaBusca);
    campoBusca.addEventListener('input', () => {
      atualizarBusca();
      mostrarBusca(true);
    });
    campoBusca.addEventListener('focus', abrirBusca);
    campoBusca.addEventListener('click', abrirBusca);
    formBusca.addEventListener('focusout', (evento) => {
      if (!formBusca.contains(evento.relatedTarget)) fecharBusca();
    });
    listaBusca.addEventListener('mousedown', (evento) => evento.preventDefault()); // o clique na lista não tira o foco do campo
    formBusca.addEventListener('keydown', teclaNaBusca);
    formBusca.addEventListener('submit', (evento) => {
      evento.preventDefault();
      const { termo, categorias, pecas } = resultadosDaBusca();
      if (!termo) irParaPecas({});
      else if (categorias.length) irParaPecas({ peca: categorias[0].dataset.valor });
      else if (pecas.length) irParaPecas({}, pecas[0].id);
      else abrirBusca(); // sem resultado: a lista mostra o aviso
    });
  }

  /* ===== Ida para a página de peças ===== */

  function enderecoDePecas(filtros, destaque) {
    const parametros = new URLSearchParams();
    Object.keys(filtros).forEach((grupo) => { if (filtros[grupo]) parametros.set(grupo, paraSlug(filtros[grupo])); });
    const consulta = parametros.toString();
    return '/pecas/' + (consulta ? '?' + consulta : '') + (destaque ? '#' + destaque : '');
  }

  function irParaPecas(filtros, destaque) {
    fecharBusca();
    if (catalogo) catalogo.mostrar(filtros, destaque || null);
    else window.location.href = enderecoDePecas(filtros, destaque);
  }

  // Links internos fecham menu, busca e janela; na própria página de peças, mudam o catálogo sem recarregar
  function inicializarLinksInternos() {
    document.addEventListener('click', (evento) => {
      const link = evento.target.closest('a[href^="/"]');
      if (!link || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
      fecharMenu();
      fecharBusca();
      if (janelaAberta) fecharJanela(false);
      if (catalogo && link.pathname === '/pecas/') {
        evento.preventDefault();
        catalogo.mostrarDoEndereco(link.search, link.hash);
      }
    });
  }

  /* ===== Página de peças: filtros (na URL), grade e peça em destaque (#id) ===== */

  function criarCatalogo() {
    const grade = document.querySelector('[data-grade]');
    if (!grade) return null;
    const GRUPOS = ['peca', 'modalidade', 'cor', 'secao'];
    const chips = Array.from(document.querySelectorAll('[data-filtro]'));
    const contador = document.querySelector('[data-contador]');
    const vazio = document.querySelector('[data-vazio]');
    const acoes = document.querySelector('[data-filtros-acoes]');
    const chipSecao = document.querySelector('[data-tirar-secao]');
    const semFiltro = () => ({ peca: null, modalidade: null, cor: null, secao: null });
    let filtros = semFiltro();
    let destaque = null;

    // Lê ?peca=top&modalidade=academia&cor=rosa&secao=nova-colecao, ou #id da peça (link do WhatsApp)
    function lerDoEndereco(consulta, fragmento) {
      let id = '';
      try { id = decodeURIComponent((fragmento || '').slice(1)); }
      catch (erro) { id = ''; } // # malformado: mostra o catálogo sem destaque
      if (pecaPorId(id)) return { filtros: semFiltro(), destaque: id };
      const parametros = new URLSearchParams(consulta);
      const lidos = semFiltro();
      chips.forEach((chip) => {
        if (parametros.get(chip.dataset.filtro) === paraSlug(chip.dataset.valor)) lidos[chip.dataset.filtro] = chip.dataset.valor;
      });
      lidos.secao = SECOES.find((secao) => paraSlug(secao) === parametros.get('secao')) || null;
      return { filtros: lidos, destaque: null };
    }

    function gravarNoEndereco() {
      const parametros = new URLSearchParams(window.location.search);
      GRUPOS.forEach((grupo) => {
        if (filtros[grupo]) parametros.set(grupo, paraSlug(filtros[grupo]));
        else parametros.delete(grupo);
      });
      const consulta = parametros.toString();
      history.replaceState(null, '', '/pecas/' + (consulta ? '?' + consulta : '') + (destaque ? '#' + destaque : ''));
    }

    function renderizar() {
      const filtradas = PECAS.filter((p) =>
        (!filtros.peca || p.peca === filtros.peca) &&
        (!filtros.modalidade || p.modalidades.includes(filtros.modalidade)) &&
        (!filtros.cor || p.cor === filtros.cor) &&
        (!filtros.secao || p.secoes.includes(filtros.secao)));
      contador.textContent = filtradas.length === 1 ? '1 peça' : filtradas.length + ' peças';
      grade.hidden = !filtradas.length;
      vazio.hidden = filtradas.length > 0;
      // A primeira linha da grade aparece na primeira tela: essas fotos carregam já; as outras, quando chegarem perto
      const colunas = grade.hidden ? 0 : getComputedStyle(grade).gridTemplateColumns.split(' ').length;
      grade.replaceChildren(...filtradas.map((peca, i) => criarCard(peca, 'grade', { titulo: 'h2', carregarJa: i < colunas, prioridade: i === 0, destaque: peca.id === destaque })));
      chips.forEach((chip) => chip.setAttribute('aria-pressed', String(filtros[chip.dataset.filtro] === chip.dataset.valor)));
      acoes.hidden = !GRUPOS.some((grupo) => filtros[grupo]);
      chipSecao.hidden = !filtros.secao;
      chipSecao.querySelector('[data-secao-rotulo]').textContent = filtros.secao || '';
    }

    function mudar(novosFiltros, novoDestaque) {
      filtros = Object.assign(semFiltro(), novosFiltros);
      destaque = novoDestaque;
      gravarNoEndereco();
      renderizar();
    }

    // No celular cada grupo de filtros é uma faixa rolável: o chip marcado pelo endereço precisa aparecer
    function mostrarChipsMarcados() {
      document.querySelectorAll('.site-filtros__opcoes').forEach((faixa) => {
        const marcado = faixa.querySelector('[aria-pressed="true"]');
        if (!marcado || faixa.scrollWidth <= faixa.clientWidth) return;
        const margem = parseFloat(getComputedStyle(faixa).paddingLeft);
        faixa.scrollLeft += marcado.getBoundingClientRect().left - faixa.getBoundingClientRect().left - margem;
      });
    }

    function rolarAteODestaque() {
      mostrarChipsMarcados();
      const alvo = destaque ? document.getElementById('peca-' + destaque) : null;
      if (alvo) alvo.scrollIntoView({ block: 'start', behavior: comportamentoDaRolagem() });
      else window.scrollTo({ top: 0, behavior: comportamentoDaRolagem() });
      (alvo || document.getElementById('pecas-titulo')).focus({ preventScroll: true });
    }

    // O botão que some (Limpar filtros, chip da seção) não pode levar o foco junto
    function manterFoco(botao) {
      if (!botao.getClientRects().length) chips[0].focus();
    }

    chips.forEach((chip) => chip.addEventListener('click', () => {
      const grupo = chip.dataset.filtro;
      mudar(Object.assign({}, filtros, { [grupo]: filtros[grupo] === chip.dataset.valor ? null : chip.dataset.valor }), null);
    }));
    chipSecao.addEventListener('click', () => {
      mudar(Object.assign({}, filtros, { secao: null }), null);
      manterFoco(chipSecao);
    });
    document.querySelectorAll('[data-limpar]').forEach((botao) => botao.addEventListener('click', () => {
      mudar(semFiltro(), null);
      manterFoco(botao);
    }));
    window.addEventListener('hashchange', () => {
      const lido = lerDoEndereco(window.location.search, window.location.hash);
      if (!lido.destaque) return;
      mudar(lido.filtros, lido.destaque);
      rolarAteODestaque();
    });

    const inicial = lerDoEndereco(window.location.search, window.location.hash);
    filtros = inicial.filtros;
    destaque = inicial.destaque;
    renderizar();
    if (destaque) rolarAteODestaque();
    else mostrarChipsMarcados();

    return {
      mostrar(novosFiltros, novoDestaque) {
        mudar(novosFiltros, novoDestaque);
        rolarAteODestaque();
      },
      mostrarDoEndereco(consulta, fragmento) {
        const lido = lerDoEndereco(consulta, fragmento);
        this.mostrar(lido.filtros, lido.destaque);
      },
    };
  }

  /* ===== Vitrines: trilhos com rolagem lateral nativa; setas só no computador ===== */

  function atualizarSetas(trilho) {
    const noInicio = trilho.scrollLeft <= 4;
    const noFim = trilho.scrollLeft + trilho.clientWidth >= trilho.scrollWidth - 4;
    document.querySelectorAll('[data-rolar][aria-controls="' + trilho.id + '"]').forEach((seta) => {
      seta.setAttribute('aria-disabled', String(Number(seta.dataset.rolar) < 0 ? noInicio : noFim));
    });
  }

  function inicializarVitrines() {
    const trilhos = Array.from(document.querySelectorAll('[data-vitrine]'));
    trilhos.forEach((trilho) => {
      const lista = trilho.id.replace('trilho-', '');
      const daSecao = PECAS.filter((p) => p.secoes.includes(trilho.dataset.vitrine));
      trilho.replaceChildren(...daSecao.map((peca) => criarCard(peca, lista, { titulo: 'h3' })));
      trilho.addEventListener('scroll', () => atualizarSetas(trilho), { passive: true });
      atualizarSetas(trilho);
    });
    document.querySelectorAll('[data-rolar]').forEach((seta) => seta.addEventListener('click', () => {
      const trilho = document.getElementById(seta.getAttribute('aria-controls'));
      trilho.scrollBy({ left: Number(seta.dataset.rolar) * trilho.clientWidth * 0.8, behavior: comportamentoDaRolagem() });
    }));
    if (trilhos.length) window.addEventListener('resize', () => trilhos.forEach(atualizarSetas));
  }

  /* ===== Vídeos: mudos e sozinhos quando entram na tela; o som só liga pelo botão, um vídeo por vez ===== */

  function inicializarVideos() {
    const videos = Array.from(document.querySelectorAll('.site-video video'));
    if (!videos.length) return;
    // Com movimento reduzido, economia de dados ou rede lenta (2g ou 3g), nada toca sozinho: fica a capa com o play
    const conexao = navigator.connection;
    const redeLenta = !!conexao && (conexao.saveData || ['slow-2g', '2g', '3g'].includes(conexao.effectiveType));
    const sozinho = !movimentoReduzido() && !redeLenta;
    const partes = (video) => ({
      play: video.parentElement.querySelector('.site-video__play'),
      som: video.parentElement.querySelector('.site-video__som'),
    });

    function carregar(video) {
      if (video.dataset.src) {
        video.preload = 'metadata';
        video.src = video.dataset.src;
        delete video.dataset.src;
      }
      // A capa de 360 px vem com a página; perto da tela, a de 720 entra se a tela pedir mais definição
      if (video.dataset.capaGrande) {
        if (video.clientWidth * (window.devicePixelRatio || 1) > 360) video.poster = video.dataset.capaGrande;
        delete video.dataset.capaGrande;
      }
    }

    function atualizarSom(video) {
      const { som } = partes(video);
      som.setAttribute('aria-pressed', String(!video.muted));
      som.querySelector('[data-rotulo]').textContent = video.muted ? 'Toque para ouvir' : 'Silenciar';
    }

    function tocar(video) {
      carregar(video);
      partes(video).play.hidden = true;
      video.play().catch((erro) => {
        if (erro.name !== 'NotAllowedError') return; // pausado antes de começar (saiu da tela): nada a fazer
        if (!video.muted) { // o navegador recusou o som: segue mudo
          video.muted = true;
          atualizarSom(video);
          tocar(video);
          return;
        }
        partes(video).play.hidden = false; // o navegador não deixou tocar sozinho (ex.: economia de bateria): fica o play
      });
    }

    function pausar(video) {
      if (!video.paused) video.pause();
      if (sozinho) return;
      delete video.dataset.liberado;
      partes(video).play.hidden = false;
    }

    const perto = new IntersectionObserver((entradas) => {
      entradas.forEach((entrada) => {
        if (!entrada.isIntersecting) return;
        carregar(entrada.target);
        perto.unobserve(entrada.target);
      });
    }, { rootMargin: '50% 0px' });

    const naTela = new IntersectionObserver((entradas) => {
      entradas.forEach((entrada) => {
        const video = entrada.target;
        if (entrada.intersectionRatio >= 0.6) {
          if (sozinho || video.dataset.liberado) tocar(video);
        } else {
          pausar(video);
        }
      });
    }, { threshold: [0, 0.6] });

    videos.forEach((video) => {
      const { play, som } = partes(video);
      play.hidden = sozinho;
      play.addEventListener('click', () => {
        video.dataset.liberado = '1';
        tocar(video);
        som.focus();
      });
      som.addEventListener('click', () => {
        const ligar = video.muted;
        if (ligar) {
          videos.forEach((outro) => {
            if (outro === video || outro.muted) return;
            outro.muted = true;
            atualizarSom(outro);
          });
        }
        video.muted = !ligar;
        atualizarSom(video);
        if (ligar) {
          video.dataset.liberado = '1';
          tocar(video);
        }
      });
      perto.observe(video);
      naTela.observe(video);
    });
  }

  /* ===== Pop-up de ofertas: uma vez, depois de ~8 s ou de meia página rolada; visto, volta só em 7 dias ===== */

  function marcarErro(campo, comErro) {
    const erro = document.getElementById('erro-' + campo.name);
    erro.hidden = !comErro;
    if (comErro) {
      campo.setAttribute('aria-invalid', 'true');
      campo.setAttribute('aria-describedby', erro.id);
    } else {
      campo.removeAttribute('aria-invalid');
      campo.removeAttribute('aria-describedby');
    }
  }

  function limparErrosOfertas() {
    marcarErro(document.getElementById('oferta-nome'), false);
    marcarErro(document.getElementById('oferta-interesse'), false);
  }

  function aoRolarPagina() {
    const rolavel = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY >= rolavel / 2) mostrarOfertas();
  }

  function mostrarOfertas() {
    clearTimeout(timerOfertas);
    const ativo = document.activeElement;
    const ocupada = janelaAberta || !painelMenu.hidden || !listaBusca.hidden || (ativo && /^(INPUT|SELECT|TEXTAREA)$/.test(ativo.tagName));
    if (ocupada) {
      timerOfertas = setTimeout(mostrarOfertas, 8000);
      return;
    }
    window.removeEventListener('scroll', aoRolarPagina);
    guardar(CHAVE_OFERTAS, String(Date.now()));
    abrirJanela('ofertas');
  }

  function agendarOfertas() {
    if (document.querySelector('.site-404')) return; // página não encontrada: sem pop-up
    const vista = Number(lerGuardado(CHAVE_OFERTAS));
    if (vista && Date.now() - vista < SETE_DIAS) return;
    if (document.documentElement.scrollHeight < window.innerHeight * 1.5) return; // página curta: não arma
    timerOfertas = setTimeout(mostrarOfertas, 8000);
    window.addEventListener('scroll', aoRolarPagina, { passive: true });
  }

  // O envio não grava nada: só abre o WhatsApp com a mensagem pronta
  function inicializarOfertas() {
    const form = document.querySelector('[data-ofertas]');
    const nome = document.getElementById('oferta-nome');
    const interesse = document.getElementById('oferta-interesse');
    nome.addEventListener('input', () => marcarErro(nome, false));
    interesse.addEventListener('change', () => marcarErro(interesse, false));
    form.addEventListener('submit', (evento) => {
      evento.preventDefault();
      const nomeDigitado = Array.from(nome.value.trim()).slice(0, 60).join(''); // por caractere: não parte emoji
      const semNome = !nomeDigitado;
      const semInteresse = !interesse.value;
      marcarErro(nome, semNome);
      marcarErro(interesse, semInteresse);
      if (semNome || semInteresse) {
        (semNome ? nome : interesse).focus();
        return;
      }
      abrirNovaAba(linkWhatsApp(mensagemOfertas(nomeDigitado, interesse.value)));
      form.reset();
      fecharJanela();
    });
    agendarOfertas();
  }

  /* ===== Início ===== */

  favoritos = lerFavoritos();
  catalogo = criarCatalogo();
  inicializarVitrines();
  atualizarFavoritos();
  inicializarJanelas();
  inicializarMenu();
  inicializarBusca();
  inicializarLinksInternos();
  inicializarVideos();
  inicializarOfertas();
})();
