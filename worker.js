// Só /videos/* passa por este Worker (assets.run_worker_first no wrangler.jsonc).
// Ele devolve o arquivo inteiro; com cache.enabled, a Cloudflare corta o Range e responde 206,
// que é o que o iPhone exige para tocar MP4.
export default {
  fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
