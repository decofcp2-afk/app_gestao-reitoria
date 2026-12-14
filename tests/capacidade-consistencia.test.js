const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const A = require('../appsel-firestore.js');
const { carga, etapa, processo, servidor } = require('./helpers.js');

function cenario(tipoCD, statusExterno) {
  return {
    processos: [processo({ modalidade: 'Contratação Direta', tipoCD, d0: '2026-01-02' })],
    etapas: [
      etapa({ etapa: 'Envio ao SEL', ordem: 7, status: 'Concluída' }),
      etapa({ etapa: 'Fase externa — Contratação Direta', fase: 'Externa', ordem: 8, status: statusExterno })
    ],
    cargas: [carga({ servidor: 'Ana', ativo: true, p1: 5 }), carga({ servidor: 'Ana', fase: 'Externa' })],
    servidores: [servidor({ nome: 'Ana' })]
  };
}

for (const tipo of ['Inexigibilidade', 'Adesão']) {
  test(`Capacidade e pendências concordam com a conclusão de ${tipo} com status antigo`, () => {
    const c = cenario(tipo, 'Não iniciada');
    assert.equal(A.construir(c.processos, c.etapas, c.cargas).processos[0].status, 'ok');
    const cap = A.construirCapacidade(c.cargas, c.processos, c.etapas, c.servidores);
    assert.equal(cap.resumoInt[0].total, 0);
    assert.equal(cap.registrosExt.length, 0);
    assert.deepEqual(A.pontuacoesPendentes(c.cargas, c.processos, c.etapas), []);
  });
}

for (const tipo of ['Dispensa com disputa', 'Dispensa sem disputa']) {
  test(`Pendência externa de ${tipo} reaparece mesmo com Não se aplica gravado`, () => {
    const c = cenario(tipo, 'Não se aplica');
    assert.notEqual(A.construir(c.processos, c.etapas, c.cargas).processos[0].status, 'ok');
    assert.deepEqual(A.pontuacoesPendentes(c.cargas, c.processos, c.etapas).map(p => p.fase), ['ext']);
  });
}

test('A fase corrente da capacidade independe da ordem de retorno do Firestore', () => {
  const etapas = [
    etapa({ ordem: 2, status: 'Não iniciada' }),
    etapa({ ordem: 1, status: 'Concluída' }),
    etapa({ ordem: 8, fase: 'Externa', status: 'Não iniciada' })
  ];
  const cargas = [carga({ servidor: 'Ana', ativo: true, p1: 5 })];
  const procs = [processo({ modalidade: 'Pregão Eletrônico' })];
  const equipe = [servidor({ nome: 'Ana' })];
  assert.equal(A.construirCapacidade(cargas, procs, etapas, equipe).resumoInt[0].total, 5);
  assert.equal(A.construirCapacidade(cargas, procs, etapas.slice().reverse(), equipe).resumoInt[0].total, 5);
});

test('Fase externa inaplicável não entra como carga futura enquanto a interna está ativa', () => {
  const c = cenario('Inexigibilidade', 'Não iniciada');
  c.etapas[0].status = 'Em andamento';
  const r = A.construirCapacidade(c.cargas, c.processos, c.etapas, c.servidores);
  assert.equal(r.resumoInt[0].total, 5);
  assert.equal(r.resumoExt[0].futurosQtd, 0);
  assert.equal(r.registrosExt.length, 0);
  assert.deepEqual(A.pontuacoesPendentes(c.cargas, c.processos, c.etapas), []);
});

test('Condicionais mantêm o retorno para fila e preservam as coleções recebidas', () => {
  const c = cenario('Adesão', 'Não se aplica');
  c.etapas[1].motivoAtraso = 'RETORNO PARA FILA: aguardando documentos';
  const antes = JSON.stringify(c);
  const r = A.construirCapacidade(c.cargas, c.processos, c.etapas, c.servidores);
  assert.equal(r.resumoInt[0].total, 0);
  assert.deepEqual(A.pontuacoesPendentes(c.cargas, c.processos, c.etapas), []);
  assert.equal(JSON.stringify(c), antes);
});

test('Etapas todas inaplicáveis não geram carga ativa ou futura', () => {
  const c = cenario('Inexigibilidade', 'Não iniciada');
  c.etapas[0].etapa = 'IRP'; c.etapas[0].status = 'Não iniciada';
  const r = A.construirCapacidade(c.cargas, c.processos, c.etapas, c.servidores);
  assert.equal(r.resumoInt[0].total, 0);
  assert.equal(r.registrosInt.length + r.registrosExt.length, 0);
});

test('Cobrança no backend usa as mesmas condicionais do app, sem alterar documentos', () => {
  const c = cenario('Inexigibilidade', 'Não iniciada');
  const antes = JSON.stringify(c);
  const context = vm.createContext({ console, _fsColecaoArray_: col => ({ cargas: c.cargas, processos: c.processos, etapas: c.etapas })[col] });
  vm.runInContext(fs.readFileSync(require.resolve('../apps-script/Code.gs'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(require.resolve('../apps-script/FirestoreSync.gs'), 'utf8'), context);
  context._fsColecaoArray_ = col => ({ cargas: c.cargas, processos: c.processos, etapas: c.etapas })[col];
  assert.equal(context._pontuacoesPendentesFs_().length, 0);
  c.processos[0].tipoCD = 'Dispensa sem disputa';
  c.etapas[1].status = 'Não se aplica';
  assert.equal(context._pontuacoesPendentesFs_()[0].fase, 'ext');
  c.processos[0].tipoCD = 'Inexigibilidade'; c.etapas[1].status = 'Não iniciada';
  assert.equal(JSON.stringify(c), antes);
});
