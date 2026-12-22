/* Catálogo provisório da Esmeralda: esta lista gera todos os cards (vitrines, página de peças, busca e favoritos).
   Cada foto aponta para /img/{arquivo}-{largura}.webp, gerada em 240, 360 e na largura original, sem ampliar; largura e altura são as do original. */

const SECOES = ['Nova coleção', 'Em alta', 'Escolhas da casa'];

const PECAS = [
  { id: 'conjunto-gola-alta-branco', nome: 'Conjunto Gola Alta e Saia-short Plissada Branco', peca: 'Conjunto', cor: 'Branco', modalidades: ['Academia', 'Corrida'], secoes: ['Nova coleção', 'Em alta'],
    fotos: [{ arquivo: 'conjunto-branco-gola-alta-saia-plissada', largura: 518, altura: 640 }, { arquivo: 'conjunto-branco-gola-alta-saia-plissada-2', largura: 360, altura: 640 }] },
  { id: 'conjunto-azul-marinho', nome: 'Conjunto Blusa e Short-saia Azul-marinho', peca: 'Conjunto', cor: 'Azul-marinho', modalidades: ['Academia', 'Jiu-jitsu'], secoes: ['Nova coleção', 'Escolhas da casa'],
    fotos: [{ arquivo: 'conjunto-azul-marinho', largura: 518, altura: 640 }] },
  { id: 'macaquinho-chocolate', nome: 'Macaquinho Alça Fina Chocolate', peca: 'Macaquinho', cor: 'Chocolate', modalidades: ['Academia', 'Jiu-jitsu'], secoes: ['Em alta', 'Escolhas da casa'],
    fotos: [{ arquivo: 'macaquinho-chocolate', largura: 480, altura: 640 }] },
  { id: 'conjunto-rosa', nome: 'Conjunto Top e Short Rosa', peca: 'Conjunto', cor: 'Rosa', modalidades: ['Academia', 'Corrida'], secoes: ['Nova coleção', 'Em alta'],
    fotos: [{ arquivo: 'conjunto-rosa', largura: 480, altura: 640 }] },
  { id: 'macaquinho-terracota', nome: 'Macaquinho com Zíper Terracota', peca: 'Macaquinho', cor: 'Terracota', modalidades: ['Academia'], secoes: ['Nova coleção', 'Escolhas da casa'],
    fotos: [{ arquivo: 'macaquinho-terracota-ziper', largura: 480, altura: 640 }] },
  { id: 'macaquinho-preto-debrum', nome: 'Macaquinho Alça Cruzada Preto com Debrum Branco', peca: 'Macaquinho', cor: 'Preto', modalidades: ['Academia', 'Jiu-jitsu'], secoes: ['Em alta', 'Escolhas da casa'],
    fotos: [{ arquivo: 'macaquinho-preto-debrum-branco', largura: 640, altura: 640, posicao: '75% center' }] },
  { id: 'bolsa-vinho', nome: 'Bolsa Puffer Vinho', peca: 'Bolsa', cor: 'Vinho', modalidades: [], secoes: ['Nova coleção', 'Escolhas da casa'],
    fotos: [{ arquivo: 'bolsa-vinho', largura: 518, altura: 640 }] },
  // As fotos das jaquetas têm o play do Instagram gravado no meio: o card fica com a vaga até chegar a foto da peça.
  { id: 'jaqueta-rosa', nome: 'Jaqueta com Zíper Rosa', peca: 'Terceira peça', cor: 'Rosa', modalidades: ['Academia', 'Corrida'], secoes: ['Nova coleção'], fotos: [] },
  { id: 'jaqueta-caramelo', nome: 'Jaqueta Cropped Caramelo', peca: 'Terceira peça', cor: 'Caramelo', modalidades: ['Academia'], secoes: ['Em alta', 'Escolhas da casa'], fotos: [] },
];
