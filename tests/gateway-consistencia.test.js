const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const source = html.slice(html.indexOf('  function invoke('), html.indexOf('  // Guardião de sessão'));
test('SDK ausente não desvia leituras/escritas do modo Firestore para a planilha antiga', async () => {
  const calls = [], errors = [];
  const context = vm.createContext({ window: { APPSEL_CONFIG: { firestoreAtivo: true, firebase: {} } }, OFFLINE_MODE: false, console,
    callApi: (route, params) => calls.push(params.method) });
  vm.runInContext(source, context);
  context.invoke('getEtapasParaApp', [], () => assert.fail('não deve retornar sucesso'), e => errors.push(e.message));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 0);
  assert.match(errors[0] || '', /Firestore|Firebase/i);
  context.invoke('salvarOrdemFilaApp', [], () => {}, () => {});
  assert.deepEqual(calls, ['fs_salvarOrdemFilaApp']);
});
test('Exceção síncrona no SDK chega ao handler de erro da tela', async () => {
  const errors = [];
  const context = vm.createContext({ window: { APPSEL_CONFIG: { firestoreAtivo: true, firebase: {} }, firebase: {},
    AppselFirestore: { carregar() { throw new Error('Falha ao iniciar a leitura'); } } }, OFFLINE_MODE: false, console,
    callApi: () => assert.fail('não deve consultar a planilha') });
  vm.runInContext(source, context);
  context.invoke('getEtapasParaApp', [], () => {}, e => errors.push(e.message));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, ['Falha ao iniciar a leitura']);
});
