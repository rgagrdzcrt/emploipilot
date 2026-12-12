/* Window Shop — recherches Vinted préparées pour Zia (window-shop.html, window-shop.json).
 *
 * Rien n'est lu sur Vinted : la page compose seulement des liens de recherche
 * (mots, catégorie, prix maximum, taille, plus récents d'abord) et garde sur
 * l'appareil les réglages, les favoris et la dernière ouverture de chaque recherche. */
'use strict';

/** Règles pures (testées par tests/window-shop.test.js, sans navigateur). */
var WindowShopCore = (function () {
  const VINTED = 'https://www.vinted.fr/catalog';
  // Recherche personnelle sur tout Vinted : ni catégorie ni taille.
  const TOUT = { id: 'tout', titre: 'Tout Vinted', court: 'Vinted', catalog: [], taille: null, budget: 40 };
  const SIZE_KEYS = ['pointure', 'vetements'];

  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  function sectionOf(data, id) {
    return data.sections.find(s => s.id === id) || TOUT;
  }

  /** Toutes les recherches à plat, avec un identifiant stable (rayon + mots). */
  function flatten(data, custom) {
    const out = [];
    for (const sec of data.sections) {
      for (const g of sec.groupes) {
        for (const r of g.recherches) {
          out.push({ id: sec.id + ':' + slug(r.q), q: r.q, label: r.label || r.q, note: r.note || '',
            section: sec.id, group: g.id, groupTitle: g.titre });
        }
      }
    }
    for (const c of custom || []) {
      out.push({ id: c.id, q: c.q, label: c.q, note: '', section: c.section, group: 'perso',
        groupTitle: 'Mes recherches', budget: c.budget || null, custom: true });
    }
    return out;
  }

  function defaultSettings(data) {
    const budgets = {};
    for (const s of data.sections) budgets[s.id] = s.budget;
    const t = data.tailles || {};
    return {
      budgets,
      tailles: {
        pointure: { label: t.pointure || '', ids: [] },
        vetements: { label: t.vetements || '', ids: [] },
      },
    };
  }

  const cleanIds = ids => (Array.isArray(ids) ? ids : [])
    .map(Number).filter(n => Number.isInteger(n) && n > 0).filter((n, i, a) => a.indexOf(n) === i);

  /** Réglages enregistrés (ou importés par lien) posés sur ceux par défaut, valeur par valeur. */
  function mergeSettings(defaults, saved) {
    const out = JSON.parse(JSON.stringify(defaults));
    if (!saved || typeof saved !== 'object') return out;
    for (const id of Object.keys(out.budgets)) {
      const b = Number(saved.budgets && saved.budgets[id]);
      if (Number.isFinite(b) && b > 0 && b < 10000) out.budgets[id] = Math.round(b);
    }
    for (const k of SIZE_KEYS) {
      const t = saved.tailles && saved.tailles[k];
      if (!t || typeof t !== 'object') continue;
      if (typeof t.label === 'string') out.tailles[k].label = t.label.slice(0, 20);
      out.tailles[k].ids = cleanIds(t.ids);
    }
    return out;
  }

  /** Paramètres Vinted d'une recherche : catégorie et taille du rayon, prix maximum. */
  function paramsFor(search, data, settings) {
    const sec = sectionOf(data, search.section);
    const size = sec.taille && settings.tailles[sec.taille];
    return {
      q: search.q,
      catalog: sec.catalog || [],
      sizeIds: size ? size.ids : [],
      budget: search.budget || settings.budgets[sec.id] || sec.budget || null,
    };
  }

  function buildUrl(p) {
    const parts = ['search_text=' + encodeURIComponent(p.q || '')];
    for (const c of p.catalog || []) parts.push('catalog[]=' + encodeURIComponent(c));
    for (const s of p.sizeIds || []) parts.push('size_ids[]=' + encodeURIComponent(s));
    if (p.budget > 0) parts.push('price_to=' + encodeURIComponent(p.budget), 'currency=EUR');
    parts.push('order=newest_first');
    return VINTED + '?' + parts.join('&');
  }

  /** Numéros de taille lus dans un lien Vinted filtré (size_ids[]=…, encodé ou non). */
  function parseSizeIds(text) {
    let s = String(text || '');
    try { s = decodeURIComponent(s); } catch (e) { /* lien mal formé : lu tel quel */ }
    const ids = [];
    const re = /size_ids(?:\[\d*\])?=([\d,]+)/gi;
    let m;
    while ((m = re.exec(s))) ids.push(...m[1].split(','));
    return cleanIds(ids);
  }

  function startOfDay(t) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function dayKey(t) {
    const d = new Date(t);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function relDay(ts, now) {
    if (!ts) return 'jamais ouverte';
    const n = Math.round((startOfDay(now) - startOfDay(ts)) / 864e5);
    if (n <= 0) return 'ouverte aujourd’hui';
    if (n === 1) return 'ouverte hier';
    return 'ouverte il y a ' + n + ' j';
  }

  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h;
  }

  /** Tournée du jour : les favoris d'abord (la moitié au plus), puis les recherches
   *  ouvertes il y a le plus longtemps, un rayon après l'autre. À égalité (jamais
   *  ouvertes), l'ordre change chaque jour. */
  function pickTour(list, opened, favs, today, n) {
    n = n || 8;
    const age = s => opened[s.id] || 0;
    const byAge = (a, b) => age(a) - age(b) || hash(today + a.id) - hash(today + b.id);
    const favSet = new Set(favs || []);
    const out = list.filter(s => favSet.has(s.id)).sort(byAge).slice(0, Math.ceil(n / 2));
    const queues = {};
    for (const s of list.filter(s => !favSet.has(s.id)).sort(byAge)) (queues[s.section] = queues[s.section] || []).push(s);
    const keys = Object.keys(queues).sort();
    while (out.length < n && keys.some(k => queues[k].length)) {
      for (const k of keys) if (queues[k].length && out.length < n) out.push(queues[k].shift());
    }
    return out.map(s => s.id);
  }

  function matches(search, text) {
    const t = norm(text).trim();
    if (!t) return true;
    const hay = norm(search.label + ' ' + search.q + ' ' + search.note + ' ' + search.groupTitle);
    return t.split(/\s+/).every(w => hay.includes(w));
  }

  return { VINTED, TOUT, norm, slug, sectionOf, flatten, defaultSettings, mergeSettings, paramsFor, buildUrl,
    parseSizeIds, startOfDay, dayKey, relDay, pickTour, matches };
})();

/* ---------- Page ---------- */
(function () {
  if (typeof document === 'undefined' || !document.getElementById('app')) return;
  const C = WindowShopCore;
  const KEY = 'windowshop_v1';
  const TOUR_SIZE = 8;
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

  let data = null;
  let settings = null;
  let state = load();
  let filterText = '';

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function save() {
    state.settings = settings;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* navigation privée : rien n'est gardé */ }
  }

  const opened = () => (state.opened = state.opened || {});
  const favs = () => (state.favs = state.favs || []);
  const custom = () => (state.custom = state.custom || []);
  const all = () => C.flatten(data, custom());
  const byId = id => all().find(s => s.id === id);
  const urlOf = s => C.buildUrl(C.paramsFor(s, data, settings));
  const sizeSet = k => settings.tailles[k] && settings.tailles[k].ids.length > 0;

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function copy(text, done) {
    const ok = () => toast(done);
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(ok, () => fallback());
    } else fallback();
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { toast('Copie impossible : sélectionne le texte à la main.'); }
      ta.remove();
    }
  }

  /* --- Critères en tête de page --- */
  function renderCriteria() {
    const chips = data.sections.map(s => `<span class="chip">${esc(s.court)} ≤ ${settings.budgets[s.id]} €</span>`);
    const p = settings.tailles.pointure, v = settings.tailles.vetements;
    chips.push(sizeSet('pointure')
      ? `<span class="chip">Pointure ${esc(p.label || 'réglée')}</span>`
      : '<button type="button" class="chip chip-todo" data-act="settings">Pointure à régler</button>');
    chips.push(sizeSet('vetements')
      ? `<span class="chip">Taille ${esc(v.label || 'réglée')}</span>`
      : `<button type="button" class="chip chip-todo" data-act="settings">Taille ${esc(v.label)} à régler</button>`);
    chips.push('<span class="chip chip-soft">Plus récentes d’abord</span>');
    $('#criteria').innerHTML = chips.join('');

    const missing = ['pointure', 'vetements'].filter(k => !sizeSet(k));
    $('#nudge').hidden = missing.length === 0;
    if (missing.length) {
      const what = missing.length === 2 ? 'ta pointure et ta taille' : missing[0] === 'pointure' ? 'ta pointure' : 'ta taille';
      $('#nudge').innerHTML = `<p>Règle ${what} une fois (une minute) : les recherches ne montreront plus que ce qui te va.</p>`
        + '<button type="button" class="btn btn-small" data-act="settings">Régler</button>';
    }
  }

  /* --- Tournée du jour --- */
  function tourIds() {
    const today = C.dayKey(Date.now());
    const list = all();
    const known = new Set(list.map(s => s.id));
    const t = state.tour;
    if (!t || t.date !== today || !Array.isArray(t.ids) || t.ids.some(id => !known.has(id))) {
      state.tour = { date: today, ids: C.pickTour(list, opened(), favs(), today, TOUR_SIZE) };
      save();
    }
    return state.tour.ids;
  }

  function renderTour() {
    const since = C.startOfDay(Date.now());
    const items = tourIds().map(byId).filter(Boolean);
    const done = items.filter(s => (opened()[s.id] || 0) >= since).length;
    const finished = done === items.length && items.length > 0;
    $('#tour').innerHTML = `
      <div class="tour-head">
        <h2>Ta tournée du jour</h2>
        <span class="tour-count${finished ? ' is-done' : ''}">${done} / ${items.length}</span>
      </div>
      <p class="tour-intro">${finished
        ? 'Tournée finie. Reviens demain, ou pioche dans les rayons plus bas.'
        : 'Huit recherches que tu n’as pas ouvertes depuis longtemps, favoris en tête. Une nouvelle sélection chaque jour.'}</p>
      <div class="tour-list">${items.map(s => {
        const isDone = (opened()[s.id] || 0) >= since;
        return `<a class="tour-item${isDone ? ' is-done' : ''}" href="${esc(urlOf(s))}" target="_blank" rel="noopener" data-open="${esc(s.id)}">
          <span class="tour-sec">${esc(C.sectionOf(data, s.section).court)}</span>
          <span class="tour-label">${esc(s.label)}</span>
          <span class="tour-tick" aria-hidden="true">${isDone ? '✓' : '↗'}</span>
        </a>`;
      }).join('')}</div>`;
  }

  /* --- Onglets --- */
  function tabs() {
    return [
      ...data.sections.map(s => ({ id: s.id, label: s.court, count: all().filter(x => x.section === s.id && !x.custom).length })),
      { id: 'favoris', label: 'Favoris', count: favs().filter(byId).length },
      { id: 'perso', label: 'Mes recherches', count: custom().length },
      { id: 'messages', label: 'Messages' },
      { id: 'astuces', label: 'Astuces' },
    ];
  }

  function currentTab() {
    const ids = tabs().map(t => t.id);
    return ids.includes(state.tab) ? state.tab : ids[0];
  }

  function renderTabs() {
    const cur = currentTab();
    $('#tabs').innerHTML = tabs().map(t => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === cur}">${esc(t.label)}${t.count ? ` <b>${t.count}</b>` : ''}</button>`).join('');
    const searchable = data.sections.some(s => s.id === cur) || cur === 'favoris' || cur === 'perso';
    $('#filterWrap').hidden = !searchable;
  }

  /* --- Cartes --- */
  function card(s, withSection) {
    const fav = favs().includes(s.id);
    const meta = [];
    if (withSection) meta.push(esc(C.sectionOf(data, s.section).court));
    if (s.custom) meta.push('≤ ' + (C.paramsFor(s, data, settings).budget || '—') + ' €');
    meta.push(esc(C.relDay(opened()[s.id], Date.now())));
    return `<article class="card${opened()[s.id] ? '' : ' is-new'}">
      <a class="card-link" href="${esc(urlOf(s))}" target="_blank" rel="noopener" data-open="${esc(s.id)}">
        <span class="card-label">${esc(s.label)}</span>
        ${s.note ? `<span class="card-note">${esc(s.note)}</span>` : ''}
        <span class="card-meta">${meta.join(' · ')}</span>
      </a>
      <button type="button" class="fav" data-fav="${esc(s.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Retirer des favoris' : 'Ajouter aux favoris'} : ${esc(s.label)}">${fav ? '★' : '☆'}</button>
      ${s.custom ? `<button type="button" class="del" data-del="${esc(s.id)}" aria-label="Supprimer : ${esc(s.label)}">×</button>` : ''}
    </article>`;
  }

  function empty(msg) {
    return `<p class="empty">${msg}</p>`;
  }

  function renderSection(sec) {
    const list = all().filter(s => s.section === sec.id && !s.custom && C.matches(s, filterText));
    if (!list.length) return empty('Aucune recherche ne correspond à ce filtre.');
    const size = settings.tailles[sec.taille];
    const head = `<p class="section-intro">${esc(sec.catalogNom)} · jusqu’à ${settings.budgets[sec.id]} € · `
      + (size && size.ids.length ? `${sec.taille === 'pointure' ? 'pointure' : 'taille'} ${esc(size.label || 'réglée')}` : 'toutes tailles')
      + '</p>';
    return head + sec.groupes.map(g => {
      const cards = list.filter(s => s.group === g.id);
      if (!cards.length) return '';
      return `<section class="group" data-group="${esc(g.id)}">
        <div class="group-head"><h2>${esc(g.titre)}</h2><span class="group-count">${cards.length}</span></div>
        ${g.intro ? `<p class="group-intro">${esc(g.intro)}</p>` : ''}
        <div class="grid">${cards.map(s => card(s)).join('')}</div>
      </section>`;
    }).join('');
  }

  function renderFavs() {
    const list = favs().map(byId).filter(Boolean).filter(s => C.matches(s, filterText));
    if (!favs().length) return empty('Touche l’étoile d’une recherche pour la garder ici. Tes favoris passent en tête de la tournée du jour.');
    if (!list.length) return empty('Aucun favori ne correspond à ce filtre.');
    return `<div class="grid">${list.map(s => card(s, true)).join('')}</div>`;
  }

  function renderPerso() {
    const opts = [...data.sections, C.TOUT].map(s => {
      const b = s === C.TOUT ? '' : ` (≤ ${settings.budgets[s.id]} €)`;
      return `<option value="${s.id}">${esc(s.titre)}${b}</option>`;
    }).join('');
    const list = all().filter(s => s.custom && C.matches(s, filterText));
    return `<form class="add" id="addSearch">
        <label class="field field-wide"><span>Mots à chercher</span><input name="q" required maxlength="80" placeholder="ex. bottes bordeaux talon" autocomplete="off"></label>
        <label class="field"><span>Rayon</span><select name="section">${opts}</select></label>
        <label class="field field-small"><span>Prix max</span><input name="budget" type="number" min="1" max="9999" inputmode="numeric" placeholder="€"></label>
        <button class="btn">Ajouter</button>
      </form>
      <p class="hint">Bottes et corsets gardent ta taille et leur prix maximum ; « Tout Vinted » cherche partout, sans taille.</p>
      ${custom().length ? (list.length ? `<div class="grid">${list.map(s => card(s, true)).join('')}</div>` : empty('Aucune recherche ne correspond à ce filtre.'))
        : empty('Ajoute ici tes propres recherches : une couleur, une matière, une marque qui manque.')}`;
  }

  function renderMessages() {
    return `<p class="section-intro">À coller dans la messagerie Vinted.</p>`
      + data.messages.map(m => `<article class="msg">
        <h2>${esc(m.titre)}</h2>
        <p>${esc(m.texte)}</p>
        <button type="button" class="btn btn-small btn-ghost" data-copy="${esc(m.id)}">Copier</button>
      </article>`).join('');
  }

  function renderAstuces() {
    return `<ol class="tips">${data.astuces.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`;
  }

  function renderPanel() {
    const cur = currentTab();
    const sec = data.sections.find(s => s.id === cur);
    $('#panel').innerHTML = sec ? renderSection(sec)
      : cur === 'favoris' ? renderFavs()
        : cur === 'perso' ? renderPerso()
          : cur === 'messages' ? renderMessages()
            : renderAstuces();
  }

  function render() {
    renderCriteria();
    renderTour();
    renderTabs();
    renderPanel();
  }

  /* --- Réglages --- */
  function renderSettings() {
    const bottes = data.sections.find(s => s.taille === 'pointure');
    const corsets = data.sections.find(s => s.taille === 'vetements');
    const sizeBlock = (key, title, labelName, placeholder, sec, q) => {
      const t = settings.tailles[key];
      const link = C.buildUrl({ q, catalog: sec ? sec.catalog : [] });
      return `<section class="set">
        <h3>${title}</h3>
        <label class="field"><span>${labelName}</span><input data-size-label="${key}" value="${esc(t.label)}" placeholder="${placeholder}" maxlength="20" autocomplete="off"></label>
        <ol class="steps">
          <li><a href="${esc(link)}" target="_blank" rel="noopener">Ouvre les ${sec ? esc(sec.titre.toLowerCase()) : 'annonces'} sur Vinted</a>, de préférence dans le navigateur.</li>
          <li>Dans le filtre « Taille », coche ${key === 'pointure' ? 'ta pointure' : 'ta taille'} (plusieurs si tu veux).</li>
          <li>Copie l’adresse de la page et colle-la ici :</li>
        </ol>
        <input class="paste" data-size-link="${key}" placeholder="https://www.vinted.fr/catalog?…" inputmode="url" autocomplete="off">
        <p class="status" data-size-status="${key}">${t.ids.length
          ? `Filtre réglé ✓ (${plural(t.ids.length, 'taille', 'tailles')}) <button type="button" class="link" data-clear-size="${key}">Retirer</button>`
          : 'Pas encore réglé : toutes les tailles s’affichent.'}</p>
      </section>`;
    };
    $('#settingsBody').innerHTML = `
      <section class="set">
        <h3>Prix maximum</h3>
        ${data.sections.map(s => `<label class="field field-inline"><span>${esc(s.titre)}</span>
          <input type="number" min="1" max="9999" inputmode="numeric" data-budget="${s.id}" value="${settings.budgets[s.id]}"> €</label>`).join('')}
      </section>
      ${sizeBlock('pointure', 'Ta pointure', 'Pointure', 'ex. 38', bottes, 'bottes')}
      ${sizeBlock('vetements', 'Ta taille (corsets)', 'Taille', 'ex. S / 36', corsets, 'corset')}
      <section class="set">
        <h3>Sur un autre appareil</h3>
        <p class="hint">Les réglages restent sur cet appareil. Pour les retrouver ailleurs (ou les régler sur ordinateur puis les envoyer sur le téléphone), copie ce lien et ouvre-le là-bas.</p>
        <button type="button" class="btn btn-ghost" data-act="share">Copier le lien de mes réglages</button>
      </section>
      <section class="set">
        <button type="button" class="link link-danger" data-act="reset">Tout remettre à zéro (réglages, favoris, historique)</button>
      </section>`;
  }

  function openSettings() {
    renderSettings();
    const d = $('#settings');
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }

  function shareLink() {
    const payload = { budgets: settings.budgets, tailles: settings.tailles };
    return location.origin + location.pathname + '#r=' + encodeURIComponent(JSON.stringify(payload));
  }

  function importFromHash() {
    const m = /^#r=(.+)$/.exec(location.hash);
    if (!m) return false;
    let payload = null;
    try { payload = JSON.parse(decodeURIComponent(m[1])); } catch (e) { payload = null; }
    history.replaceState(null, '', location.pathname + location.search);
    if (!payload) { toast('Lien de réglages illisible.'); return false; }
    settings = C.mergeSettings(settings, payload);
    save();
    toast('Réglages enregistrés sur cet appareil.');
    return true;
  }

  /* --- Événements --- */
  function markOpened(id) {
    opened()[id] = Date.now();
    save();
    // Après la navigation (nouvel onglet ou app Vinted) : la carte affiche « ouverte aujourd'hui ».
    setTimeout(render, 250);
  }

  document.addEventListener('click', e => {
    const open = e.target.closest('[data-open]');
    if (open) { markOpened(open.getAttribute('data-open')); return; }

    const tab = e.target.closest('[data-tab]');
    if (tab) {
      state.tab = tab.getAttribute('data-tab');
      save();
      renderTabs();
      renderPanel();
      return;
    }

    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const id = fav.getAttribute('data-fav');
      const list = favs();
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1); else list.push(id);
      save();
      renderTabs();
      renderPanel();
      return;
    }

    const del = e.target.closest('[data-del]');
    if (del) {
      const id = del.getAttribute('data-del');
      state.custom = custom().filter(c => c.id !== id);
      state.favs = favs().filter(f => f !== id);
      save();
      render();
      return;
    }

    const cp = e.target.closest('[data-copy]');
    if (cp) {
      const m = data.messages.find(x => x.id === cp.getAttribute('data-copy'));
      if (m) copy(m.texte, 'Message copié');
      return;
    }

    const clear = e.target.closest('[data-clear-size]');
    if (clear) {
      settings.tailles[clear.getAttribute('data-clear-size')].ids = [];
      save();
      renderSettings();
      render();
      return;
    }

    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.getAttribute('data-act');
    if (a === 'settings') openSettings();
    else if (a === 'share') copy(shareLink(), 'Lien copié : ouvre-le sur l’autre appareil.');
    else if (a === 'reset') {
      if (!confirm('Effacer les réglages, les favoris, tes recherches et l’historique sur cet appareil ?')) return;
      state = {};
      settings = C.defaultSettings(data);
      save();
      renderSettings();
      render();
      toast('Tout est remis à zéro.');
    }
  });

  // Clic du milieu ou « ouvrir dans un nouvel onglet » au clavier.
  document.addEventListener('auxclick', e => {
    const open = e.target.closest('[data-open]');
    if (open && e.button === 1) markOpened(open.getAttribute('data-open'));
  });

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'filter') {
      filterText = el.value;
      renderPanel();
      return;
    }
    if (el.hasAttribute('data-budget')) {
      const v = Number(el.value);
      if (Number.isFinite(v) && v > 0) {
        settings.budgets[el.getAttribute('data-budget')] = Math.round(v);
        save();
        render();
      }
      return;
    }
    if (el.hasAttribute('data-size-label')) {
      settings.tailles[el.getAttribute('data-size-label')].label = el.value.trim().slice(0, 20);
      save();
      render();
      return;
    }
    if (el.hasAttribute('data-size-link')) {
      const key = el.getAttribute('data-size-link');
      const status = document.querySelector(`[data-size-status="${key}"]`);
      if (!el.value.trim()) return;
      const ids = C.parseSizeIds(el.value);
      if (!ids.length) {
        status.textContent = 'Aucune taille dans ce lien : coche d’abord la taille dans le filtre de Vinted, puis recopie l’adresse.';
        status.classList.add('is-error');
        return;
      }
      settings.tailles[key].ids = ids;
      save();
      renderSettings();
      render();
      toast(key === 'pointure' ? 'Pointure réglée sur toutes les bottes.' : 'Taille réglée sur tous les corsets.');
    }
  });

  document.addEventListener('submit', e => {
    if (e.target.id !== 'addSearch') return;
    e.preventDefault();
    const f = new FormData(e.target);
    const q = String(f.get('q') || '').trim();
    if (!q) return;
    const section = String(f.get('section') || 'tout');
    const budget = Math.round(Number(f.get('budget'))) || null;
    custom().push({ id: 'perso:' + C.slug(q) + '-' + Date.now().toString(36), q, section, budget: budget > 0 ? budget : null });
    save();
    render();
    toast('Recherche ajoutée');
  });

  function init() {
    settings = C.mergeSettings(C.defaultSettings(data), state.settings);
    importFromHash();
    const total = all().filter(s => !s.custom).length;
    $('#count').textContent = total;
    $('#maj').textContent = new Date(data.maj + 'T12:00:00').toLocaleDateString('fr-FR');
    $('#app').classList.remove('is-loading');
    render();
  }

  fetch('window-shop.json', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { data = d; init(); })
    .catch(() => {
      $('#panel').innerHTML = empty('Les recherches n’ont pas pu se charger. Vérifie la connexion puis recharge la page.');
      $('#app').classList.remove('is-loading');
    });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
