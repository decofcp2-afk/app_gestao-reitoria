const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
function trecho(nome, proximo) {
  return html.slice(html.indexOf('function ' + nome), html.indexOf('function ' + proximo));
}
function contexto() {
  const cache = new Map();
  const ctx = vm.createContext({
    SERVIDOR: 'Ana', DADOS_CARREGADOS: true, DATA: [], FILA: [], SERV_DATA: [],
    NOTIF: { prox: [{ antigo: true }], venc: [{ antigo: true }], pont: [], atas: [] },
    CALENDARIO_FERIADOS: {}, CALENDARIO_MUNICIPIO: 'Rio de Janeiro', MODO_CONTAGEM_PRAZOS: 'corridos',
    NOTIF_DIAS_AVISO: 3, TRIGGER_STATUS: true, OFFLINE_LAST_SYNC: '',
    localStorage: { getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v) },
    document: { getElementById: () => null }, atualizarBadgeNotif_() {},
    _coletarNotificacoesLocais_: () => ({ prox: [], venc: [] })
  });
  vm.runInContext(trecho('offlineCacheKeyFor_', 'offlineFmtTs_') + trecho('salvarCacheOffline_', 'carregarCacheOffline_') + trecho('sincronizarNotificacoesLocais_', 'refrescarAposMudancaEtapa_'), ctx);
  return { ctx, cache };
}
test('Lista vazia confirmada limpa alertas e substitui o cache offline anterior', () => {
  const { ctx, cache } = contexto();
  ctx.DATA = [{ id: 'removido' }]; ctx.salvarCacheOffline_();
  ctx.DATA = [];
  ctx.sincronizarNotificacoesLocais_();
  const salvo = JSON.parse(cache.get(ctx.offlineCacheKeyFor_('Ana')));
  assert.deepEqual(salvo.data, []);
  assert.deepEqual(salvo.notificacoes.prox, []);
  assert.deepEqual(salvo.notificacoes.venc, []);
});
test('Alertas recebidos antes da primeira leitura não substituem um cache válido', () => {
  const { ctx, cache } = contexto();
  ctx.DATA = [{ id: 'salvo' }]; ctx.salvarCacheOffline_();
  ctx.DATA = []; ctx.DADOS_CARREGADOS = false;
  ctx.salvarCacheOffline_();
  assert.equal(JSON.parse(cache.get(ctx.offlineCacheKeyFor_('Ana'))).data[0].id, 'salvo');
});
