// Tests des règles du site (pilot.js, profiles.js), sans navigateur.
// Lancer : node --test tests/front.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// Faux navigateur minimal : profiles.js touche au DOM en se chargeant.
const stub = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub), apply: () => stub, set: () => true,
});
function profileOf(id) {
  const ctx = { document: stub, window: stub, navigator: stub, location: { search: '', hash: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  vm.createContext(ctx);
  vm.runInContext(read('profiles.js') + `;this.__p = ZCRT_PROFILES[${JSON.stringify(id)}];`, ctx);
  return ctx.__p;
}

/** Extrait du code de pilot.js entre deux repères, exécuté avec les variables données. */
function slice(from, to, vars) {
  const src = read('pilot.js');
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `repères introuvables : ${from} / ${to}`);
  const names = Object.keys(vars);
  return new Function(...names, src.slice(a, b) + ';return {isPurged, isUnwanted, applySync: typeof applySync === "function" ? applySync : null};')(
    ...names.map(n => vars[n]));
}

const ryan = profileOf('ryan');
const rules = slice('const PURGE_BEFORE', 'function purgeOffers', {
  ACTIVE_PROFILE: ryan, CATS: ryan.cats, categoryOf: o => o.category || 'stock', sectorOf: o => o.sector || '',
});

test('remise à zéro : candidatures envoyées avant le 12/11 supprimées, entretiens gardés', () => {
  const cases = [
    [{ status: 'Candidature envoyée', appliedDate: '2026-11-05' }, true],
    [{ status: 'Refus', appliedDate: '2026-11-01' }, true],
    [{ status: 'À relancer', appliedDate: '2026-11-10' }, true],
    [{ status: 'Candidature envoyée', appliedDate: '2026-11-15' }, false],
    [{ status: 'Entretien', appliedDate: '2026-11-01' }, false],
    [{ status: 'À examiner' }, false],
  ];
  for (const [o, expected] of cases) assert.strictEqual(rules.isPurged(o), expected, JSON.stringify(o));
});

test('« À postuler » : offres non voulues retirées, les autres gardées', () => {
  const cases = [
    ['Approvisionneur H/F', '', true], ['Magasinier approvisionneur', '', false],
    ['Magasinier cariste H/F', '', true], ['Stockiste / conseiller de vente', '', true],
    ["Responsable d'exploitation logistique", '', false], ["Directeur d'exploitation logistique", '', true],
    ['Préparateur de commandes', 'Vous êtes titulaire du CACES 1 et 3.', true],
    ['Préparateur de commandes', 'CACES 1 souhaité.', false],
    ['Gestionnaire de stock H/F', '', false], ['Assistant logistique', '', false],
    ['E.Leclerc - Réceptionnaire - H/F', '', true], ['Magasinier réceptionnaire', '', false],
    ['Responsable optimisation des stocks', '', false], ['Assistant achats', '', true],
    ['Gestionnaire stock et approvisionnements', '', false],
  ];
  for (const [title, notes, expected] of cases) {
    assert.strictEqual(rules.isPurged({ status: 'À postuler', title, notes }), expected, title);
  }
  // Une candidature déjà envoyée n'est jamais retirée pour son intitulé.
  assert.strictEqual(rules.isPurged({ status: 'Candidature envoyée', appliedDate: '2026-11-18', title: 'Cariste' }), false);
  // Michael Page : retiré de « À postuler » quel que soit le métier, jamais une candidature envoyée.
  assert.strictEqual(rules.isPurged({ status: 'À postuler', title: 'Magasinier H/F', company: 'MICHAEL PAGE ADVERTISING' }), true);
  assert.strictEqual(rules.isPurged({ status: 'À postuler', title: 'Chef de rayon', category: 'encadrement', company: 'Michael Page' }), true);
  assert.strictEqual(rules.isPurged({ status: 'À postuler', title: 'Magasinier H/F', company: 'Darty' }), false);
  assert.strictEqual(rules.isPurged({ status: 'Candidature envoyée', appliedDate: '2026-11-18', title: 'Magasinier', company: 'Michael Page' }), false);
});

test('« À postuler » : règles d’intitulé limitées aux métiers de la logistique', () => {
  const r = slice('const PURGE_BEFORE', 'function purgeOffers', {
    ACTIVE_PROFILE: ryan, CATS: ryan.cats, categoryOf: o => o.category || 'stock', sectorOf: o => o.sector || '',
  });
  const cases = [
    // Encadrement et tri : hors du périmètre de Ryan depuis le 12/12/2026 (stock et logistique seulement).
    ['Responsable de point de vente', 'encadrement', '', true], ['Chef de caisse', 'encadrement', '', true],
    ['Responsable adjoint de magasin', 'encadrement', '', true], ['Chef de rayon fruits et légumes', 'encadrement', '', true],
    ['Manager Drive (F/H) - Hypermarché', 'encadrement', '', true],
    // Stock : ni gros sites, quai, manutention ou livraison ; « Stock Manager », chef d'équipe et coordinateur restent.
    ['Responsable de Secteur Logistique H/F', 'stock', '', true], ['Chef d’équipe logistique', 'stock', '', false],
    ['Agent de quai H/F', 'stock', '', true], ['Agent de quai H/F', 'tri', '', true], ['MAGASINIER LIVREUR', 'stock', '', false], ['Chauffeur livreur', 'stock', '', true],
    ['Responsable entrepôt logistique', 'stock', '', false],
    ['Stock Manager H/F', 'stock', '', false], ['Coordinateur logistique', 'stock', '', false],
    ['Préparateur de commandes vendeur', 'stock', '', true],
    ['Agent de tri', 'tri', 'CACES 1 obligatoire.', true], ['Agent de tri', 'tri', '', true],
  ];
  for (const [title, category, notes, expected] of cases) {
    assert.strictEqual(r.isPurged({ status: 'À postuler', title, category, notes }), expected, title);
  }
  // 27/11/2026 : technicien logistique gardé dans la santé seulement ; logistique et approvisionnement gardé.
  const postuler = o => r.isPurged({ status: 'À postuler', category: 'stock', ...o });
  assert.strictEqual(postuler({ title: 'Technicien logistique', sector: 'sante' }), false);
  assert.strictEqual(postuler({ title: 'Technicien logistique' }), false); // partout depuis le 13/12/2026
  assert.strictEqual(postuler({ title: 'Technicien de maintenance', sector: 'sante' }), true);
  assert.strictEqual(postuler({ title: 'Référent logistique et approvisionnement' }), false);
});

test('profil de Ryan : chaque onglet a libellé, icône, CV, modèle de lettre, score et missions', () => {
  const ctx = { document: stub, window: stub, navigator: stub, location: { search: '', hash: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  vm.createContext(ctx);
  vm.runInContext(read('profiles.js') + ';this.__info = CAT_INFO;', ctx);
  vm.runInContext(read('compose.js') + ';this.__lp = LETTER_PROFILE;', ctx);
  vm.runInContext(read('letters.js') + ';this.__lt = LETTER_TAILOR;', ctx);
  const html = read('index.html'), pilot = read('pilot.js');
  // Préparation de commandes et logistique aéroport retirées le 27/11/2026.
  assert.deepStrictEqual([...ryan.cats], ['stock']);
  for (const c of ryan.cats) {
    assert.ok(ctx.__info[c] && ctx.__info[c].label, `libellé ${c}`);
    assert.ok(html.includes(`<symbol id="i-${ctx.__info[c].icon}"`), `icône ${c}`);
    assert.ok(ryan.cv[c], `CV ${c}`);
    assert.ok(ryan.fit.cats[c] && ryan.fit.cats[c].titles.length, `score ${c}`);
    assert.ok(new RegExp(`\\n  ${c}: \`Madame, Monsieur,`).test(pilot), `modèle de lettre ${c}`);
    assert.ok(ctx.__lp.ryan.domains[c] && ctx.__lp.ryan.defaultQualities[c], `lettre composée ${c}`);
    assert.ok((ctx.__lt.ryan.missions[c] || []).length >= 4, `missions ${c}`);
  }
  // Jamais « c'est précisément le métier que j'exerce » pour un poste jamais occupé tel quel.
  for (const c of ['preparation', 'encadrement', 'aeroport', 'tri']) assert.strictEqual(ctx.__lp.ryan.domains[c].exact, false);
});

test('lettres de Ryan : conformes au CV stock et propres à chaque entreprise', () => {
  const pilot = read('pilot.js').replace(/\r\n/g, '\n'); // copie Windows : fins de ligne CRLF
  const fn = name => {
    const a = pilot.indexOf(`function ${name}(`), b = pilot.indexOf('\n}\n', a);
    assert.ok(a >= 0 && b > a, `fonction ${name} introuvable`);
    return pilot.slice(a, b + 2);
  };
  const jobWord = pilot.indexOf('const JOB_WORD_RE');
  const ctx = {
    ACTIVE_PROFILE: ryan,
    norm: s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''),
    jobCategory: o => o.category,
    infosOf: () => ({ prenom: 'Ryan', nom: 'CARTIER GAZARD', disponibilite: 'immédiatement' }),
  };
  vm.createContext(ctx);
  vm.runInContext([fn('fitText'), pilot.slice(jobWord, pilot.indexOf('\n', jobWord)), fn('letterPoste'), fn('cityOf'),
    read('letters.js'), read('compose.js'), 'this.__letter = composeLetter;'].join('\n'), ctx);
  const letter = o => ctx.__letter({ id: o.title + '|' + o.company, contract: 'CDI', notes: '', ...o });
  const out = Object.fromEntries(Object.entries({
    carrefour: { title: 'Magasinier H/F', company: 'CARREFOUR', category: 'stock',
      notes: 'Réception des marchandises et mise en rayon. Chaussures de sécurité fournies, mutuelle santé.' },
    sephora: { title: 'Coordinateur stock', company: 'Sephora', category: 'stock', notes: 'Suivi des stocks, gestion des ruptures et inventaires.' },
    darty: { title: 'Magasinier', company: 'Darty', category: 'stock', notes: 'Réception des livraisons.' },
    interim: { title: 'Préparateur de commandes', company: 'Manpower', category: 'preparation', contract: 'Intérim',
      notes: 'Préparation des commandes. Chaussures de sécurité, mutuelle santé.' },
    piste: { title: 'Agent de piste', company: 'Swissport', category: 'aeroport', notes: 'Chargement des bagages.' },
    kenvue: { title: 'Agent de tri colis', company: 'Kenvue', category: 'tri', notes: 'Tri des colis et contrôle des écarts.' },
  }).map(([k, o]) => [k, letter(o)]));
  for (const [k, l] of Object.entries(out)) {
    // CV stock seulement : ni rayon (Monoprix, E.Leclerc), ni vente (COS), ni ancien intitulé, ni WMS.
    assert.ok(!/Monoprix|Leclerc|\bCOS\b|WMS|Agent de stock|Plus récemment/.test(l), `${k} :\n${l}`);
  }
  assert.match(out.carrefour, /Carrefour/);
  assert.match(out.carrefour, /la distribution alimentaire/);
  // Intitulé introuvable (annonce collée sans titre) : jamais « un poste de ce poste ».
  for (let i = 0; i < 6; i++) {
    for (const company of ['', 'Picard']) {
      const l = letter({ title: '', company, category: 'stock', id: 'x' + i + company, notes: 'Vous rangez la réserve.' });
      assert.ok(!/de ce poste|que ce poste/.test(l), l);
    }
  }
  assert.match(out.sephora, /Coordinateur stock chez Aroma-Zone|Chez Aroma-Zone, comme coordinateur stock/);
  assert.match(out.sephora, /beauté/);
  assert.match(out.darty, /Revenir chez Darty/);
  // Agence jamais nommée ; « chaussures de sécurité » n'est pas la mode, « mutuelle santé » pas la santé.
  assert.ok(!/Manpower|la mode|la santé/.test(out.interim), out.interim);
  assert.match(out.piste, /Swissport/);
  assert.match(out.piste, /aéroportuaire/);
  assert.match(out.kenvue, /la santé/);
  // Temps de trajet calculé par la collecte : le site est proche du domicile (jamais pour un département).
  assert.match(letter({ title: 'Magasinier', company: 'Picard', category: 'stock', location: 'Rosny-sous-Bois (93)', trajetMin: 22 }),
    /J'habite à Bondy, à environ 20 minutes de Rosny-sous-Bois/);
  assert.ok(!/J'habite/.test(letter({ title: 'Magasinier', company: 'Picard', category: 'stock', location: 'Seine-Saint-Denis (93)', trajetMin: 22 })));
});

test('lettre en PDF : fichier valide, accents, justifiée, coordonnées en tête, nom de fichier', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(read('letterpdf.js') + ';this.__pdf = buildLetterPdf; this.__name = letterPdfName; this.__city = pdfSenderCity;', ctx);
  const infos = { prenom: 'Ryan', nom: 'CARTIER GAZARD', adresse: '12 rue de la Gare, 93140 Bondy', telephone: '+33 6 00 00 00 00', email: 'ryan@example.com' };
  const text = 'Madame, Monsieur,\n\nVotre offre de magasinier chez Carrefour a retenu toute mon attention : '
    + 'c’est précisément le métier que j’exerce depuis près de 4 ans. '
    + 'Réception, contrôle et mise en stock « au quotidien » — sans écart, avec rigueur et méthode. '.repeat(3)
    + '\n\nJe vous prie d’agréer, Madame, Monsieur, l’expression de mes salutations distinguées.'
    + '\n\nRyan CARTIER GAZARD\n+33 6 00 00 00 00 — ryan@example.com';
  const pdf = ctx.__pdf({ text, infos, company: 'Carrefour', city: 'Rosny-sous-Bois', poste: 'magasinier', date: new Date(2026, 10, 21) });
  assert.ok(pdf.startsWith('%PDF-1.4\n') && pdf.endsWith('%%EOF\n'));
  assert.ok(/^[\n\x20-\x7e]*$/.test(pdf), 'PDF en ASCII : les décalages sont des octets');
  // Table xref : chaque décalage pointe sur son objet, startxref sur « xref » ; longueurs de flux exactes.
  const start = Number(pdf.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  assert.strictEqual(pdf.slice(start, start + 5), 'xref\n');
  pdf.slice(start).match(/^\d{10} 00000 n $/gm).forEach((e, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, Number(e.slice(0, 10))), `objet ${i + 1}`));
  for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const end = m.index + m[0].length + Number(m[1]);
    assert.strictEqual(pdf.slice(end, end + 10), '\nendstream');
  }
  assert.match(pdf, /\(Madame, Monsieur,\) Tj/);
  assert.match(pdf, /\(Objet : Candidature au poste de magasinier\) Tj/);
  assert.match(pdf, /\(Bondy, le 21 novembre 2026\) Tj/);
  assert.match(pdf, /\(Carrefour\) Tj/);
  assert.match(pdf, /\\351/); // « é » en WinAnsi
  assert.match(pdf, /\\222/); // « ’ »
  assert.match(pdf, /\\227/); // « — »
  assert.match(pdf, /\\253/); // « « »
  assert.match(pdf, / [1-9][\d.]* Tw /, 'lignes justifiées');
  assert.strictEqual(pdf.split('(ryan@example.com) Tj').length, 2, 'coordonnées une seule fois, en tête');
  assert.match(pdf, /\/Count 1 /);
  // Lettre longue : deuxième page.
  const long = ctx.__pdf({ text: text.replace('Madame, Monsieur,', 'Madame, Monsieur,\n\n' + 'Une phrase de plus. '.repeat(330)), infos });
  assert.match(long, /\/Count 2 /);
  assert.strictEqual(ctx.__name(infos, 'Carrefour'), 'Lettre_motivation_CARTIER_GAZARD_Ryan_Carrefour.pdf');
  assert.strictEqual(ctx.__name({}, 'L’Oréal'), 'Lettre_motivation_L_Oreal.pdf');
  assert.deepStrictEqual(['Bondy 93140', '12 rue X, 93140 Bondy', 'Bondy (93)', '12 rue X'].map(a => ctx.__city(a)), ['Bondy', 'Bondy', 'Bondy', '']);
});

test('trajet de Ryan : plus d’une heure masqué, sauf Paris, 93 et lieux proches à vol d’oiseau (Roissy, Tremblay)', () => {
  const src = read('pilot.js');
  const a = src.indexOf('const TRAJET'), b = src.indexOf('/* ---------- Statuts', a);
  assert.ok(a >= 0 && b > a);
  const make = trajet => new Function('ACTIVE_PROFILE', 'deptOf', src.slice(a, b) + '\nreturn { isTooFar, tooFarReason };')({ trajet }, o => o.dept);
  const r = make(ryan.trajet), old = make(undefined);
  // Lieux réels (lieux.json, 14/12/2026) : km depuis Bondy, minutes en transports un mardi à 8 h 30.
  const at = (dept, km, trajetMin) => ({ dept, km, trajetMin });
  assert.strictEqual(r.isTooFar(at('93', 9.6, 70)), false, 'Tremblay-en-France');
  assert.strictEqual(r.isTooFar(at('93', 9.7, 70)), false, 'Stains');
  assert.strictEqual(r.isTooFar(at('95', 10.8, 56)), false, 'Roissy-en-France');
  assert.strictEqual(r.isTooFar(at('95', 9.3, 74)), false, 'Gonesse');
  assert.strictEqual(r.isTooFar(at('77', 10.9, 68)), false, 'Mitry-Mory');
  assert.strictEqual(r.isTooFar(at('77', 8.6, 58)), false, 'Chelles');
  assert.strictEqual(r.isTooFar(at('94', 6, 61)), false, 'Fontenay-sous-Bois');
  assert.strictEqual(r.isTooFar(at('75', 15.5, 68)), false, 'Paris 15e');
  assert.strictEqual(r.isTooFar(at('92', 14.3, 77)), true, 'Gennevilliers');
  assert.strictEqual(r.isTooFar(at('94', 13.5, 87)), true, 'Créteil');
  assert.strictEqual(r.isTooFar(at('77', 15.3, 84)), true, 'Croissy-Beaubourg');
  assert.strictEqual(r.isTooFar(at('92', 18.3, 57)), false, 'La Défense : moins d’une heure');
  // Lieu donné au département seulement.
  assert.strictEqual(r.isTooFar({ dept: '93' }), false);
  assert.strictEqual(r.isTooFar({ dept: '95' }), false);
  assert.strictEqual(r.isTooFar({ dept: '77' }), true);
  assert.strictEqual(r.isTooFar({ dept: '94' }), true);
  assert.strictEqual(r.isTooFar({ ...at('92', 14.3, 77), status: 'À postuler' }), false); // offre suivie : jamais masquée
  assert.match(r.tooFarReason(at('92', 14.3, 77)), /77 min \(14,3 km\)/);
  assert.match(r.tooFarReason({ dept: '94' }), /lieu imprécis \(94\)/);
  // Autres profils : règle d'avant (Paris et 93 gardés, lieu imprécis gardé).
  assert.strictEqual(old.isTooFar(at('93', 9.6, 70)), false);
  assert.strictEqual(old.isTooFar({ dept: '94' }), false);
  assert.strictEqual(old.isTooFar(at('94', 6, 61)), true);
});

test('stockistes : 15 jours et jamais masqués par un type, sauf cariste et direction', () => {
  const src = read('pilot.js');
  const a = src.indexOf('const JOB_TYPES'), b = src.indexOf('function hiddenTypes', a);
  assert.ok(a >= 0 && b > a);
  const t = new Function('norm', 'profile', 'ACTIVE_PROFILE', 'parseDate', 'offerDate', 'deptOf', 'categoryOf',
    src.slice(a, b) + '\nfunction hiddenTypes() { return DEFAULT_HIDDEN_TYPES; }\nreturn { maxAgeDays, hidingType, tooOld, zoneHides };')(
    s => String(s || '').toLowerCase(), {}, { zones: ryan.zones }, s => (s ? new Date(s) : null), o => o.date, o => o.dept, o => o.category);
  // Zones de Ryan : 92, 77 et 95 masqués le 12/12/2026, réaffichés le 13/12/2026 (le trajet décide).
  assert.deepStrictEqual([...ryan.zones.hidden], []);
  assert.strictEqual(t.zoneHides({ title: 'Magasinier', dept: '77', category: 'stock' }), false);
  assert.strictEqual(t.zoneHides({ title: 'Stockiste H/F', dept: '92', category: 'stock' }), false);
  assert.strictEqual(t.zoneHides({ title: 'Magasinier', dept: '75', category: 'stock' }), false);
  assert.strictEqual(t.zoneHides({ title: 'Magasinier', dept: '93', category: 'stock' }), false);
  assert.strictEqual(t.zoneHides({ title: 'Magasinier', dept: '95', category: 'stock' }), false);
  assert.strictEqual(t.zoneHides({ title: 'Magasinier Orly', dept: '94', category: 'stock' }), false);
  const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString();
  assert.strictEqual(t.maxAgeDays({ title: 'Stockiste H/F' }), 15);
  assert.strictEqual(t.maxAgeDays({ title: 'Employé de réserve' }), 15);
  assert.strictEqual(t.maxAgeDays({ title: 'Magasinier' }), 7);
  assert.strictEqual(t.tooOld({ title: 'Stockiste', date: daysAgo(10) }), false);
  assert.strictEqual(t.tooOld({ title: 'Magasinier', date: daysAgo(10) }), true);
  assert.strictEqual(t.tooOld({ title: 'Magasinier', date: daysAgo(6) }), false);
  assert.strictEqual(t.tooOld({ title: 'Stockiste', date: daysAgo(16) }), true);
  // Types masqués par défaut (luxe, cosmétique, week-end…) : sans effet sur un stockiste.
  assert.strictEqual(t.hidingType({ title: 'Stockiste luxe H/F' }), undefined);
  assert.strictEqual(t.hidingType({ title: 'Stockiste parfumerie week-end' }), undefined);
  assert.strictEqual((t.hidingType({ title: 'Conseiller de vente luxe' }) || {}).id, 'luxe');
  assert.strictEqual((t.hidingType({ title: 'Stockiste cariste CACES' }) || {}).id, 'cariste');
});

test('synchro : un appareil neuf ne remplace jamais le profil du gist', () => {
  const src = read('pilot.js');
  const a = src.indexOf('function applySync'), b = src.indexOf('function applySyncCache');
  const run = (localProfile, remote, firstSync) => {
    const env = { offers: [], profile: { ...localProfile }, stored: [] };
    const fn = new Function('env', 'isPurged', 'TRACK_FIELDS', 'store', 'refreshProfileForms', 'PROFILE',
      `let offers = env.offers, profile = env.profile;\n${src.slice(a, b)}\n` +
      'const changed = applySync(env.remote, env.firstSync); return { changed, profile };');
    env.remote = remote; env.firstSync = firstSync;
    return fn(env, () => false, [], () => {}, () => {}, 'profil');
  };
  const remote = { entries: {}, profileUpdatedAt: 1000, profile: { infos: { nom: 'Ryan CARTIER GAZARD' }, updatedAt: 1000 } };
  // Profil local vide mais daté de « maintenant » (ancien défaut de migration).
  const first = run({ keywords: 'x', updatedAt: Date.now() }, remote, true);
  assert.strictEqual(first.profile.infos.nom, 'Ryan CARTIER GAZARD');
  assert.strictEqual(first.profile.updatedAt, 1000);
  // Ensuite, la modification la plus récente gagne comme avant.
  const later = run({ infos: { nom: 'Local' }, updatedAt: 2000 }, remote, false);
  assert.strictEqual(later.profile.infos.nom, 'Local');
  const older = run({ infos: { nom: 'Local' }, updatedAt: 500 }, remote, false);
  assert.strictEqual(older.profile.infos.nom, 'Ryan CARTIER GAZARD');
});

test('migration « Gazard » : ne date plus un profil qu’elle ne modifie pas', () => {
  const src = read('pilot.js');
  const a = src.indexOf("if (ACTIVE_PROFILE.id === 'ryan' && !profile.gazardMigrated)");
  const b = src.indexOf('// Profil recentré sur la logistique', a);
  const block = src.slice(a, b);
  assert.ok(/if \(changedCv\) profile\.updatedAt = Date\.now\(\);/.test(block));
  assert.ok(!/^\s*profile\.updatedAt = Date\.now\(\);/m.test(block));
});

test('service worker : réseau lent → copie locale, sinon réseau', async () => {
  // Délais réduits (4 s → 40 ms, 8 s → 80 ms) pour un test rapide.
  const src = read('sw.js').replace('= 4000', '= 40').replace('= 8000', '= 80');
  const run = async ({ netMs, netOk = true, cached }) => {
    const handlers = {}, waits = [];
    const cache = new Map(cached ? [['https://site/app.js', 'copie']] : []);
    const sandbox = {
      self: { addEventListener: (t, h) => { handlers[t] = h; }, location: { origin: 'https://site' }, skipWaiting() {}, clients: { claim() {} } },
      caches: { open: async () => ({ put: (r, v) => cache.set(r.url, v) }), match: async r => cache.get(r.url), keys: async () => [] },
      fetch: () => new Promise((ok, ko) => setTimeout(() => (netOk ? ok({ ok: true, body: 'réseau', clone() { return 'réseau'; } }) : ko(new Error('hors ligne'))), netMs)),
      Response: { error: () => 'erreur' }, URL, Promise, setTimeout, clearTimeout,
    };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    let answer;
    handlers.fetch({ request: { method: 'GET', url: 'https://site/app.js' }, respondWith: p => { answer = p; }, waitUntil: p => waits.push(p) });
    const r = await answer;
    return typeof r === 'string' ? r : r.body;
  };
  assert.strictEqual(await run({ netMs: 5, cached: true }), 'réseau');          // réseau rapide
  assert.strictEqual(await run({ netMs: 300, cached: true }), 'copie');          // réseau lent, copie
  assert.strictEqual(await run({ netMs: 5, netOk: false, cached: false }), 'erreur'); // ni réseau ni copie
  assert.strictEqual(await run({ netMs: 120, cached: false }), 'réseau');        // lent mais sans copie : on attend
});

test('nom « CARTIER GAZARD » : une seule fois, et seulement si le nom était « Gazard »', () => {
  const src = read('pilot.js');
  const a = src.indexOf('function migrateCartierGazard'), b = src.indexOf('function cvOf', a);
  const make = p => new Function('ACTIVE_PROFILE', 'store', 'PROFILE', 'env',
    `let profile = env.profile;\n${src.slice(a, b)}\nconst r1 = migrateCartierGazard(); const r2 = migrateCartierGazard();\nreturn { r1, r2, profile };`)(
    { id: 'ryan' }, () => {}, 'profil', { profile: p });
  const moved = make({ infos: { prenom: 'Ryan', nom: 'Gazard' }, updatedAt: 1 });
  assert.strictEqual(moved.profile.infos.nom, 'CARTIER GAZARD');
  assert.strictEqual(moved.profile.infos.prenom, 'Ryan');
  assert.ok(moved.profile.updatedAt > 1);
  assert.deepStrictEqual([moved.r1, moved.r2], [true, false]);
  const other = make({ infos: { nom: 'Martin' }, updatedAt: 1 });
  assert.strictEqual(other.profile.infos.nom, 'Martin');
  assert.strictEqual(other.profile.updatedAt, 1); // rien changé : pas de date avancée
  const empty = make({ updatedAt: 1 });
  assert.strictEqual(empty.profile.updatedAt, 1);
});

test('générateur de lettre : poste, entreprise, ville et contrat lus dans l’annonce collée', () => {
  const ctx = { document: stub, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, nsKey: k => k,
    deptOf: o => (/\b(bondy|rosny-sous-bois|saint-denis|bobigny)\b/i.test(o.location) ? '93' : '') };
  vm.createContext(ctx);
  vm.runInContext(read('lettre.js'), ctx);
  const d = text => { const r = ctx.lmDetect(text); return [r.title, r.company, r.location, r.contract]; };
  // Indeed : entreprise sous l'intitulé, note et lieu ensuite.
  assert.deepStrictEqual(d('Stockiste H/F\nSephora\n4,0 sur 5 étoiles\nRosny-sous-Bois (93)\nCDI\nDescription du poste\nVous rangez la réserve.'),
    ['Stockiste H/F', 'Sephora', 'Rosny-sous-Bois', 'CDI']);
  // HelloWork : « Ville - 75 ».
  assert.deepStrictEqual(d('Employé de réserve H/F\nMonoprix\nParis 11e - 75\nCDD - 6 mois\nMissions'),
    ['Employé de réserve H/F', 'Monoprix', 'Paris 11e', 'CDD']);
  // LinkedIn : entreprise au-dessus de l'intitulé, lieu suivi de « · il y a… ».
  assert.deepStrictEqual(d('ID Logistics\nPréparateur de commandes\nSaint-Denis, Île-de-France, France · il y a 2 jours · 25 candidats\nIntérim'),
    ['Préparateur de commandes', 'ID Logistics', 'Saint-Denis', 'Intérim']);
  // France Travail : « Publié le… » n'est pas l'entreprise ; elle est sous la rubrique « Entreprise ».
  assert.deepStrictEqual(d('Magasinier (H/F)\nPublié le 20 novembre 2026\n93 - BONDY - Localiser avec Mappy\nCDI\nVous rangez la réserve.\nEntreprise\nDARTY\nGrand magasin.'),
    ['Magasinier (H/F)', 'DARTY', 'Bondy', 'CDI']);
  // Repères écrits : « Entreprise : », « Lieu : », « chez X » (accents compris).
  assert.deepStrictEqual(d('Agent de stock H/F\nEntreprise : Carrefour Market\nLieu : Bobigny\nCDD'),
    ['Agent de stock H/F', 'Carrefour Market', 'Bobigny', 'CDD']);
  assert.strictEqual(ctx.lmDetect('Vous rejoindrez l’équipe chez Picard Surgelés, en CDI.').company, 'Picard Surgelés');
  // Annonce collée d'un seul bloc (téléphone) : l'intitulé s'arrête à « H/F ».
  assert.strictEqual(ctx.lmDetect('Stockiste H/F Sephora Rosny-sous-Bois (93) CDI Temps plein Au sein de notre magasin, vous rangez la réserve et réassortissez la surface de vente.').title,
    'Stockiste H/F');
  // Lettre de l'onglet : celle de la fenêtre Préparer (modèle du métier pour Zia), pas seulement composeLetter.
  ctx.composeLetter = () => '';
  assert.strictEqual(ctx.lmLetter({ title: 'Vendeuse' }), '');
  ctx.fillTemplate = o => 'Modèle : ' + o.title;
  assert.strictEqual(ctx.lmLetter({ title: 'Vendeuse' }), 'Modèle : Vendeuse');
});

test('aucun caractère de contrôle dans les fichiers du site', () => {
  for (const f of ['app.js', 'pilot.js', 'profiles.js', 'ui.js', 'compose.js', 'letters.js', 'letterpdf.js', 'lettre.js', 'sw.js', 'index.html']) {
    assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(read(f)), f);
  }
});

test('niveaux RGRD : cœur de cible, bon, repli (choix du 26/11/2026)', () => {
  const src = read('pilot.js');
  const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const code = cut('const STOCKISTE_RE', 'function maxAgeDays') + cut('const TIERS', '/* ---------- Tri et file');
  const t = new Function('ACTIVE_PROFILE', 'categoryOf', 'isExcluded', 'travelCost', 'deptOf', 'esc', 'cvFit',
    code + ';return {tierOf, collapseRepeats, REPEATS, sectorOf, sectorHides};')(
    ryan, o => o.category, () => false, o => o.trajetMin ?? 1e6, o => o.dept || '', s => String(s), o => ({ score: o.fit ?? 50 }));
  const cases = [
    ['Stockiste H/F', 'stock', 'coeur'], ['Employé·e de Réserve CDI 35H', 'stock', 'coeur'],
    ['Gestionnaire de Stocks et Approvisionnements', 'stock', 'coeur'], ['Coordinateur logistique (H/F)', 'stock', 'bon'],
    ['EMPLOYÉ(E) LOGISTIQUE ET RÉASSORT BOUTIQUE', 'stock', 'coeur'],
    ['Magasinier H/F', 'stock', 'bon'], ['Magasinier - Préparateur de commandes', 'stock', 'bon'],
    ['Agent logistique H/F', 'stock', 'repli'], ['Opérateur polyvalent logistique', 'stock', 'repli'],
    ['Agent logistique - préparateur en extra', 'stock', 'repli'],
  ];
  for (const [title, category, tier] of cases) assert.strictEqual(t.tierOf({ title, category }), tier, title);
  // Recherche pilotée par le CV (26/11/2026) : responsable logistique dans la santé et magasinier chez un
  // logisticien en cœur de cible ; peu d'adéquation au CV : repli ; grande distribution masquée.
  const tier = (title, company, fit) => t.tierOf({ id: title + company, title, company, category: 'stock', fit });
  assert.strictEqual(tier('Responsable logistique', 'AP-HP'), 'coeur');
  assert.strictEqual(tier('Responsable logistique', 'ACME'), 'bon');
  assert.strictEqual(tier('Magasinier H/F', 'GEODIS'), 'coeur');
  assert.strictEqual(tier('Magasinier H/F', 'ACME', 10), 'repli');
  assert.strictEqual(t.sectorOf({ id: 's1', title: 'Gestionnaire de stock', company: 'Clinique du Parc' }), 'sante');
  assert.strictEqual(t.sectorOf({ id: 's2', title: 'Magasinier', company: 'ACME', notes: 'Leader européen de la logistique.' }), 'logisticiens');
  assert.strictEqual(t.sectorHides({ id: 's3', title: 'Employé de réserve', company: 'Monoprix' }), true);
  assert.strictEqual(t.sectorHides({ id: 's4', title: 'Stockiste', company: 'Sephora' }), false);
  // Ajouts du 27/11/2026 : prestataires de santé à domicile, technicien logistique à l'hôpital, économe, référent.
  assert.strictEqual(t.sectorOf({ id: 's5', title: 'Magasinier', company: 'SOS Oxygène' }), 'sante');
  assert.strictEqual(t.sectorOf({ id: 's6', title: 'Gestionnaire de stock', company: 'ACME', notes: 'Prestataire de santé à domicile.' }), 'sante');
  assert.strictEqual(tier('Technicien logistique', 'Hôpital Avicenne'), 'coeur');
  assert.strictEqual(tier('Économe H/F', 'Hôtel Le Bristol'), 'bon');
  assert.strictEqual(tier('Référent logistique et approvisionnement', 'ACME'), 'bon');

  // Même poste d'une agence pour plusieurs lieux : une carte (déjà triée, sinon la plus proche).
  const o = (id, company, location, trajetMin, status) => ({ id, title: 'Préparateur de Commandes (h/f)', company, location, trajetMin, status, category: 'preparation' });
  const list = [o('a', 'ADECCO Groupe France', 'Roissy', 70), o('b', 'Adecco - France', 'Bondy', 20), o('c', 'ADECCO', 'Gonesse', 60),
    { id: 'm1', title: 'Manager de rayon', company: 'Intermarché', location: 'Paris 10e' },
    { id: 'm2', title: 'Manager de rayon', company: 'Intermarché', location: 'Bondy' }];
  assert.deepStrictEqual(t.collapseRepeats(list).map(x => x.id), ['b', 'm1', 'm2']);
  assert.deepStrictEqual(t.REPEATS.get('b'), ['Gonesse', 'Roissy']); // du plus proche au plus loin
  const triaged = [o('a', 'ADECCO', 'Roissy', 70, 'Ignorée'), o('b', 'Adecco', 'Bondy', 20)];
  assert.deepStrictEqual(t.collapseRepeats(triaged).map(x => x.id), ['a']); // la carte ignorée emporte le groupe
});

test('objectif : 2 sessions de 25 par jour, avertissement au plafond de 50', () => {
  const src = read('pilot.js');
  assert.match(src, /const DEFAULT_DAILY_GOAL = 25;/);
  assert.match(src, /const GOAL_SESSIONS = 2;/);
  assert.match(src, /const DAY_CAP = 50;/);
});

test('archivage : seules les candidatures jusqu’au 12/12 passent en « Archivée », une seule fois', () => {
  const src = read('pilot.js');
  const a = src.indexOf('const ARCHIVE_STATUSES'), b = src.indexOf('function cvOf(', a);
  assert.ok(a >= 0 && b > a);
  const archive = new Function(src.slice(a, b) + String.fromCharCode(10) + 'return archiveOldApplications;')();
  const list = [
    { id: 'a', status: 'Candidature envoyée', appliedDate: '2026-11-21' },
    { id: 'b', status: 'À relancer', appliedDate: '2026-12-12' },
    { id: 'c', status: 'Entretien', appliedDate: '2026-10-03' },
    { id: 'd', status: 'À relancer', appliedDate: '2026-12-13' },
    { id: 'e', status: 'À postuler' },
    { id: 'f', status: 'Refus', appliedDate: '2026-11-02' },
    { id: 'g', status: 'Candidature envoyée', appliedDate: '2026-11-20', archivedFrom: 'Refus' },
  ];
  assert.strictEqual(archive(list), 3);
  assert.deepStrictEqual(list.map(o => o.status), ['Archivée', 'Archivée', 'Entretien', 'À relancer', 'À postuler', 'Archivée', 'Candidature envoyée']);
  assert.strictEqual(list[0].archivedFrom, 'Candidature envoyée');
  assert.strictEqual(archive(list), 0); // une seule fois
});

test('archivée : hors des repérées, dans le filtre, et jamais purgée', () => {
  const src = read('pilot.js');
  assert.match(src, /const HORS_REPEREES = \[[^\]]*'Archivée'\];/);
  assert.match(src, /profile\.archiveMigrated/);
  assert.doesNotMatch(src, /SENT_PURGE_STATUSES = \[[^\]]*Archivée/);
  assert.match(read('ui.js'), /UI_ALL_STATUSES = \[[^\]]*'Archivée'\]/);
});

test('gabarits HTML : aucune fonction appelée qui n’existe plus (régression ec25110 : quaiDelay, uiMail)', () => {
  // Une fonction retirée mais encore appelée dans un gabarit fait planter render() dès qu'une
  // candidature est suivie : offres, suivi et synchro disparaissent (13/12/2026).
  const front = fs.readdirSync(root).filter(f => f.endsWith('.js') && f !== 'sw.js');
  const defined = new Set();
  front.forEach(f => {
    for (const m of read(f).matchAll(/(?:function\s+|(?:const|let|var)\s+)([A-Za-z_$][\w$]*)/g)) defined.add(m[1]);
  });
  ['app.js', 'ui.js', 'quai.js'].forEach(f => {
    const missing = new Set();
    for (const seg of read(f).matchAll(/\$\{([^{}`]*)\}/g)) {
      for (const m of seg[1].matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (!defined.has(m[2]) && typeof globalThis[m[2]] !== 'function') missing.add(m[2]);
      }
    }
    assert.deepStrictEqual([...missing], [], `${f} appelle des fonctions introuvables`);
  });
});

test('historique des jours : candidatures par date d’envoi, du plus ancien à hier', () => {
  const src = read('pilot.js');
  const a = src.indexOf('function dayHistory('), b = src.indexOf('function setTrack(', a);
  assert.ok(a >= 0 && b > a);
  const dayHistory = new Function(src.slice(a, b) + String.fromCharCode(10) + 'return dayHistory;')();
  const list = [
    { appliedDate: '2026-12-12' }, { appliedDate: '2026-12-12' }, { appliedDate: '2026-12-11' },
    { appliedDate: '2026-12-13' }, // aujourd'hui : compté dans l'objectif du jour, pas dans l'historique
    { appliedDate: '2026-12-05' }, // hors des 7 jours
    { status: 'À postuler' },
  ];
  const days = dayHistory(7, list, new Date(2026, 11, 13, 9));
  assert.deepStrictEqual(days.map(d => d.date), ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
  assert.deepStrictEqual(days.map(d => d.count), [0, 0, 0, 0, 0, 1, 2]);
  assert.deepStrictEqual(days.map(d => d.ago), [7, 6, 5, 4, 3, 2, 1]);
});

test('titres courts et points clés de l’annonce (quai.js)', () => {
  const p = read('pilot.js'), q = read('quai.js');
  const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
  const code = 'const deptOf = () => "";' + cut(p, 'const JOB_WORD_RE', '\n') + '\n' + cut(p, 'function cleanTitle', '\nfunction ')
    + cut(q, 'const QT_NOISE', '/* ---------- Points clés') + cut(q, 'const QK_FACTS', '/** Puces') + '\nreturn { quaiTitle, quaiFacts };';
  const { quaiTitle, quaiFacts } = new Function(code)();
  assert.strictEqual(quaiTitle('CDD 2MOIS - STOCKISTE (H/F) - GALERIES LAFAYETTE PARIS'), 'Stockiste');
  assert.strictEqual(quaiTitle('Magasinier / Magasinière en pièces aéronautiques (H/F)'), 'Magasinier en pièces aéronautiques');
  assert.strictEqual(quaiTitle('Agent logistique au sein de la Direction des Grands Evenements et Partenariats (F/H) - EC22135'), 'Agent logistique');
  assert.strictEqual(quaiTitle('WeFix - Chargé / Chargée d\'organisation logistique (H/F)', 'WeFix'), 'Chargé d\'organisation logistique');
  assert.strictEqual(quaiTitle('Stockiste H/F à Paris Galeries Lafayette du 17/08 au 21/08'), 'Stockiste');
  assert.strictEqual(quaiTitle('Coordinateur logistique anesthésie Pitié Salpêtrière F/H'), 'Coordinateur logistique anesthésie Pitié Salpêtrière');
  const text = 'Rémunération : 12,31 EUR brut/heure. Horaires : de 7h15 à 15h45, 24h/24 sur le site. CACES R485 exigé. Apport personnel : 15 000 €.';
  const facts = quaiFacts(text);
  assert.deepStrictEqual(facts.map(f => f.k), ['pay', 'hours', 'req']);
  assert.deepStrictEqual(facts.map(f => f.text), ['12,31 EUR brut/heure', 'de 7h15 à 15h45', 'CACES R485']);
  facts.forEach(f => assert.strictEqual(text.slice(f.start, f.end).trim(), f.text)); // le texte d'origine n'est pas réécrit
});
