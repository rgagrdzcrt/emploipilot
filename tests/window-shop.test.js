// Tests de la page Window Shop (window-shop.js, window-shop.json), sans navigateur ni réseau.
// Lancer : node --test tests/window-shop.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// Sans « document », window-shop.js ne définit que ses règles (WindowShopCore).
const ctx = {};
vm.createContext(ctx);
vm.runInContext(read('window-shop.js') + ';this.C = WindowShopCore;', ctx);
const C = ctx.C;
const data = JSON.parse(read('window-shop.json'));
const settings = C.defaultSettings(data);

test('données : chaque rayon a une catégorie, un prix maximum et une taille', () => {
  assert.deepStrictEqual(data.sections.map(s => s.id), ['bottes', 'corsets']);
  const [bottes, corsets] = data.sections;
  assert.deepStrictEqual(bottes.catalog, [1049]);
  assert.strictEqual(bottes.budget, 40);
  assert.strictEqual(bottes.taille, 'pointure');
  assert.deepStrictEqual(corsets.catalog, [4]);
  assert.strictEqual(corsets.budget, 20);
  assert.strictEqual(corsets.taille, 'vetements');
  assert.strictEqual(settings.tailles.vetements.label, 'S / 36');
});

test('données : recherches nombreuses, non vides, identifiants uniques', () => {
  const list = C.flatten(data, []);
  assert.ok(list.length >= 80, `${list.length} recherches`);
  for (const s of list) {
    assert.ok(s.q.trim() && s.label.trim(), JSON.stringify(s));
  }
  const ids = list.map(s => s.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'identifiants en double');
  for (const m of data.messages) assert.ok(m.id && m.titre && m.texte);
  assert.ok(data.astuces.length > 0);
});

test('lien Vinted : mots, catégorie, prix maximum, plus récents d’abord', () => {
  const s = C.flatten(data, []).find(x => x.id === 'bottes:jonak-talon');
  const url = C.buildUrl(C.paramsFor(s, data, settings));
  assert.strictEqual(url,
    'https://www.vinted.fr/catalog?search_text=jonak%20talon&catalog[]=1049&price_to=40&currency=EUR&order=newest_first');
});

test('lien Vinted : la taille réglée s’applique à son rayon seulement', () => {
  const st = C.mergeSettings(settings, { tailles: { pointure: { label: '38', ids: [58] }, vetements: { label: 'S / 36', ids: [3] } } });
  const list = C.flatten(data, []);
  const boot = C.buildUrl(C.paramsFor(list.find(x => x.section === 'bottes'), data, st));
  const corset = C.buildUrl(C.paramsFor(list.find(x => x.section === 'corsets'), data, st));
  assert.match(boot, /&size_ids\[\]=58&/);
  assert.doesNotMatch(boot, /size_ids\[\]=3&/);
  assert.match(corset, /catalog\[\]=4&size_ids\[\]=3&price_to=20&/);
});

test('recherche perso : prix propre, « Tout Vinted » sans catégorie ni taille', () => {
  const st = C.mergeSettings(settings, { tailles: { pointure: { ids: [58] } } });
  const list = C.flatten(data, [
    { id: 'perso:a', q: 'bottes bordeaux', section: 'bottes', budget: 25 },
    { id: 'perso:b', q: 'sac vintage', section: 'tout', budget: null },
  ]);
  const a = C.buildUrl(C.paramsFor(list.find(x => x.id === 'perso:a'), data, st));
  const b = C.buildUrl(C.paramsFor(list.find(x => x.id === 'perso:b'), data, st));
  assert.match(a, /catalog\[\]=1049&size_ids\[\]=58&price_to=25&/);
  assert.strictEqual(b, 'https://www.vinted.fr/catalog?search_text=sac%20vintage&price_to=40&currency=EUR&order=newest_first');
});

test('taille lue dans un lien Vinted copié (encodé ou non)', () => {
  assert.deepStrictEqual([...C.parseSizeIds('https://www.vinted.fr/catalog?catalog[]=1049&size_ids[]=58&size_ids[]=59&order=newest_first')], [58, 59]);
  assert.deepStrictEqual([...C.parseSizeIds('https://www.vinted.fr/catalog?size_ids%5B%5D=57&catalog%5B%5D=1049')], [57]);
  assert.deepStrictEqual([...C.parseSizeIds('size_ids=4,5,4')], [4, 5]);
  assert.deepStrictEqual([...C.parseSizeIds('https://www.vinted.fr/catalog?catalog[]=1049')], []);
  assert.deepStrictEqual([...C.parseSizeIds('%E0%A4%A')], []);
});

test('réglages importés : valeurs invalides ignorées', () => {
  const st = C.mergeSettings(settings, {
    budgets: { bottes: '35', corsets: -4, inconnu: 9 },
    tailles: { pointure: { label: '38', ids: [58, 'x', 58, 0] }, vetements: 'S' },
  });
  assert.strictEqual(st.budgets.bottes, 35);
  assert.strictEqual(st.budgets.corsets, 20);
  assert.strictEqual(st.budgets.inconnu, undefined);
  assert.deepStrictEqual([...st.tailles.pointure.ids], [58]);
  assert.strictEqual(st.tailles.vetements.label, 'S / 36');
  assert.strictEqual(C.mergeSettings(settings, null).budgets.bottes, 40);
});

test('tournée du jour : favoris en tête, puis les plus anciennes, rayons alternés', () => {
  const list = C.flatten(data, []);
  const now = Date.now();
  const opened = {};
  // Tout a été ouvert récemment, sauf deux recherches.
  for (const s of list) opened[s.id] = now;
  delete opened['bottes:santiags-talon'];
  delete opened['corsets:corset-vintage'];
  const favs = ['corsets:rouje-corset'];
  const tour = C.pickTour(list, opened, favs, '2026-12-12', 8);
  assert.strictEqual(tour.length, 8);
  assert.strictEqual(tour[0], 'corsets:rouje-corset');
  assert.ok(tour.includes('bottes:santiags-talon'));
  assert.ok(tour.includes('corsets:corset-vintage'));
  assert.strictEqual(new Set(tour).size, 8);
  const sections = tour.slice(1).map(id => id.split(':')[0]);
  assert.ok(sections.includes('bottes') && sections.includes('corsets'));
  // Même jour, même tournée ; un autre jour, une autre sélection parmi les jamais ouvertes.
  assert.deepStrictEqual([...C.pickTour(list, {}, [], '2026-12-12', 8)], [...C.pickTour(list, {}, [], '2026-12-12', 8)]);
  assert.notDeepStrictEqual([...C.pickTour(list, {}, [], '2026-12-12', 8)], [...C.pickTour(list, {}, [], '2026-12-13', 8)]);
});

test('dernière ouverture affichée en jours', () => {
  const now = new Date(2026, 11, 12, 10).getTime();
  assert.strictEqual(C.relDay(0, now), 'jamais ouverte');
  assert.strictEqual(C.relDay(new Date(2026, 11, 12, 8).getTime(), now), 'ouverte aujourd’hui');
  assert.strictEqual(C.relDay(new Date(2026, 11, 11, 23).getTime(), now), 'ouverte hier');
  assert.strictEqual(C.relDay(new Date(2026, 11, 8, 9).getTime(), now), 'ouverte il y a 4 j');
});

test('filtre : sans accents, tous les mots', () => {
  const s = C.flatten(data, []).find(x => x.id === 'corsets:corset-baleine');
  assert.ok(C.matches(s, 'baleiné'));
  assert.ok(C.matches(s, 'vintage corset'));
  assert.ok(!C.matches(s, 'santiags'));
  assert.ok(C.matches(s, '  '));
});
