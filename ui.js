/* ZCRT — aides d'affichage uniquement : badges, icônes, filtres actifs, compteurs
   et vue Kanban des candidatures. Aucune donnée n'est modifiée ici, hormis les
   changements de statut demandés par l'utilisateur (via setStatus existant). */

const UI_STATUS = {
  'À examiner': { key: 'examiner', icon: 'dot' },
  'À postuler': { key: 'postuler', icon: 'bookmark' },
  'Candidature envoyée': { key: 'envoyee', icon: 'send' },
  'Entretien': { key: 'entretien', icon: 'calendar' },
  'Refus': { key: 'refus', icon: 'xcircle' },
  'Ignorée': { key: 'ignoree', icon: 'eyeoff' },
  'Archivée': { key: 'archivee', icon: 'package' },
};
const UI_ALL_STATUSES = ['À examiner', 'À postuler', 'Candidature envoyée', 'Entretien', 'Refus', 'Ignorée', 'Archivée'];
const UI_APP_COLUMNS = ['Candidature envoyée', 'Entretien', 'Refus'];

function uiEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ic(name, cls) {
  return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function uiStatus(status) {
  const s = status || 'À examiner';
  const meta = UI_STATUS[s] || UI_STATUS['À examiner'];
  return `<span class="status s-${meta.key}">${ic(meta.icon)}${uiEsc(s)}</span>`;
}

function uiContract(contract) {
  const c = contract || 'À vérifier';
  const key = /cdi/i.test(c) ? 'cdi' : /cdd/i.test(c) ? 'cdd' : /int[eé]rim/i.test(c) ? 'interim' : 'verifier';
  return `<span class="contract c-${key}">${uiEsc(c)}</span>`;
}

function uiInitials(company) {
  const name = String(company || '').trim();
  if (!name || /^entreprise à vérifier/i.test(name)) return { text: '?', hue: 220 };
  const words = name.replace(/[^\p{L}\p{N}\s&]/gu, ' ').split(/\s+/).filter(Boolean);
  const text = ((words[0] || '?')[0] + (words[1] ? words[1][0] : (words[0][1] || ''))).toUpperCase();
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return { text, hue: hash % 360 };
}

function uiLogo(company) {
  const { text, hue } = uiInitials(company);
  // Logo réel de l'enseigne ou de l'agence quand on la connaît (logos.js) ; sinon les initiales.
  const domain = typeof companyDomain === 'function' ? companyDomain(company) : '';
  if (!domain) return `<div class="job-logo" style="--h:${hue}" aria-hidden="true"><span>${uiEsc(text)}</span></div>`;
  const cached = logoCached(domain);
  return `<div class="job-logo${logoClasses(cached)}" style="--h:${hue}" data-domain="${uiEsc(domain)}" aria-hidden="true"><span>${uiEsc(text)}</span>${cached && cached.src ? logoImgHtml(cached) : ''}</div>`;
}

function uiDays(o) {
  const d = typeof parseDate === 'function' ? parseDate(typeof offerDate === 'function' ? offerDate(o) : o.date) : null;
  return d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 864e5)) : null;
}

function uiAge(o) {
  const days = uiDays(o);
  if (days === null) return 'Date à vérifier';
  // Sans date de publication : on affiche depuis quand ZCRT connaît l'annonce.
  if (!o.date) return days === 0 ? "Repérée aujourd'hui" : days === 1 ? 'Repérée hier' : 'Repérée il y a ' + days + ' j';
  if (days === 0) return "Aujourd'hui";
  if (days === 1) return 'Hier';
  return 'Il y a ' + days + ' j';
}

function uiTravel(o) {
  const label = typeof travelLabel === 'function' ? travelLabel(o) : '';
  return String(label || '').replace(/^[^\p{L}\p{N}≈~]+/u, '').trim();
}

function uiIsNew(o) {
  const days = uiDays(o);
  return days !== null && days <= 2 && (o.status || 'À examiner') === 'À examiner';
}

function uiDay(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T12:00:00');
  return isNaN(d) ? uiEsc(iso) : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/* ---------- Entretiens datés (14/12/2026) ----------
 * Passer une offre en « Entretien » demande le jour et l'heure (interviewAt, heure de Paris, « 2026-12-16T14:00 »).
 * rappels.py envoie un rappel la veille et 2 h avant. « Ce n'est pas un entretien » remet la candidature
 * en « Candidature envoyée » (l'ancien tri Gmail, retiré le 12/12, en posait parfois à tort). */
function uiIvLabel(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const gap = Math.round((day(d) - day(new Date())) / 864e5);
  const when = gap === 0 ? 'aujourd’hui' : gap === 1 ? 'demain' : gap === -1 ? 'hier'
    : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return when + ' à ' + d.getHours() + ' h' + (d.getMinutes() ? ' ' + String(d.getMinutes()).padStart(2, '0') : '');
}

function uiInterview(o) {
  if (o.status !== 'Entretien') return '';
  return o.interviewAt
    ? `<button type="button" class="iv-when" onclick="ivAsk('${o.id}')" title="Modifier la date">${ic('calendar')}${uiIvLabel(o.interviewAt)}</button>`
    : `<button type="button" class="iv-when iv-none" onclick="ivAsk('${o.id}')">${ic('calendar')}Date à ajouter</button>`;
}

function ivAsk(id) {
  const o = offers.find(x => x.id === id);
  if (!o) return;
  let m = document.getElementById('ivModal');
  if (!m) {
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="ivModal"><div class="modal-card iv-card" role="dialog" aria-modal="true" aria-labelledby="ivTitle">`
      + `<div class="panel-head"><h2 id="ivTitle">Date de l’entretien</h2><button class="ghost icon-btn" type="button" data-iv="close" aria-label="Fermer">${ic('x')}</button></div>`
      + '<p class="iv-who" id="ivWho"></p><form id="ivForm"><div class="two"><div class="field"><label for="ivDay">Jour</label><input id="ivDay" type="date" required></div>'
      + '<div class="field"><label for="ivHour">Heure</label><input id="ivHour" type="time" step="300" required></div></div>'
      + '<div class="field"><label for="ivInfo">Adresse ou infos (facultatif)</label><input id="ivInfo" placeholder="Adresse, nom du recruteur, visio…"></div>'
      + '<p class="hint">Rappel sur ton téléphone la veille au soir et 2 h avant.</p>'
      + '<div class="panel-foot iv-foot"><button type="submit">Enregistrer</button><button type="button" class="ghost" data-iv="close">Plus tard</button>'
      + '<button type="button" class="ghost iv-not" data-iv="none">Ce n’est pas un entretien</button></div></form></div></div>');
    m = document.getElementById('ivModal');
    m.addEventListener('click', e => {
      const a = e.target === m ? 'close' : e.target.closest('[data-iv]')?.dataset.iv;
      if (a) ivAction(a);
    });
    document.getElementById('ivForm').addEventListener('submit', e => { e.preventDefault(); ivAction('save'); });
  }
  m.dataset.id = id;
  document.getElementById('ivWho').textContent = [o.company, o.title].filter(Boolean).join(' · ');
  const [day, hour] = String(o.interviewAt || '').split('T');
  document.getElementById('ivDay').value = day || '';
  document.getElementById('ivHour').value = (hour || '').slice(0, 5);
  document.getElementById('ivInfo').value = o.interviewInfo || '';
  m.classList.add('open');
  setTimeout(() => document.getElementById('ivDay')?.focus(), 60);
}

function ivAction(action) {
  const m = document.getElementById('ivModal');
  const o = m && offers.find(x => x.id === m.dataset.id);
  if (o && action === 'save') {
    o.interviewAt = document.getElementById('ivDay').value + 'T' + document.getElementById('ivHour').value;
    const info = document.getElementById('ivInfo').value.trim();
    if (info) o.interviewInfo = info; else delete o.interviewInfo;
    o.trackedAt = Date.now(); // la synchro envoie la date aux autres appareils et aux rappels
    save();
    toast('Entretien ' + uiIvLabel(o.interviewAt) + ' : rappel la veille et 2 h avant');
  } else if (o && action === 'none') {
    setTrack(o, o.appliedDate ? 'Candidature envoyée' : 'À postuler');
    delete o.interviewAt;
    delete o.interviewInfo;
    save();
    toast('Remise en « ' + o.status + ' »');
  }
  m?.classList.remove('open');
}

// Passage en « Entretien » (menus de statut, kanban) : demande la date. setStatus vient d'app.js, chargé après.
document.addEventListener('DOMContentLoaded', () => {
  const base = window.setStatus;
  if (typeof base !== 'function') return;
  window.setStatus = function (id, status) {
    base(id, status);
    if (status === 'Entretien') ivAsk(id);
  };
});

function uiStatusSelect(o, extraClass) {
  const st = o.status || 'À examiner';
  return `<select class="status-select${extraClass ? ' ' + extraClass : ''}" aria-label="Changer le statut" onchange="setStatus('${o.id}',this.value)">${UI_ALL_STATUSES.map(s => `<option ${s === st ? 'selected' : ''}>${s}</option>`).join('')}</select>`;
}

function uiEmpty(title, text, action) {
  return `<div class="empty">${ic('inbox', 'empty-ic')}<strong>${title}</strong><span>${text}</span>${action || ''}</div>`;
}

/* ---------- Filtres : panneau repliable (mobile) et filtres actifs ---------- */

const UI_FILTERS = [['zone', 'Zone'], ['freshness', 'Publication'], ['contract', 'Contrat'], ['status', 'Statut']];

function uiRefreshFilters() {
  const box = document.getElementById('activeFilters');
  if (!box) return;
  const chips = [];
  const q = document.getElementById('q');
  if (q && q.value.trim()) chips.push(`<button class="filter-chip" data-clear="q">« ${uiEsc(q.value.trim())} »${ic('x')}</button>`);
  UI_FILTERS.forEach(([id, label]) => {
    const el = document.getElementById(id);
    if (el && el.value !== 'all') {
      const text = el.options[el.selectedIndex]?.text || el.value;
      chips.push(`<button class="filter-chip" data-clear="${id}"><span class="muted">${label} :</span> ${uiEsc(text)}${ic('x')}</button>`);
    }
  });
  box.innerHTML = chips.length ? chips.join('') + '<button class="filter-chip clear-all" data-clear="all">Tout effacer</button>' : '';
  box.hidden = !chips.length;
  const count = document.getElementById('filtersCount');
  const n = UI_FILTERS.filter(([id]) => document.getElementById(id)?.value !== 'all').length;
  if (count) { count.textContent = n || ''; count.hidden = !n; }
}

function uiClearFilter(id) {
  const ids = id === 'all' ? ['q', ...UI_FILTERS.map(f => f[0])] : [id];
  ids.forEach(x => {
    const el = document.getElementById(x);
    if (!el) return;
    el.value = x === 'q' ? '' : 'all';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  uiRefreshFilters();
}

/* ---------- Compteurs (onglets métiers, menu) ---------- */

function uiRefreshCounts() {
  if (typeof offers === 'undefined') return;
  document.querySelectorAll('[data-count]').forEach(el => {
    el.textContent = repereesOf(el.dataset.count).length;
  });
  const apps = offers.filter(o => UI_APP_COLUMNS.includes(o.status)).length;
  document.querySelectorAll('[data-nav-count="applications"]').forEach(el => { el.textContent = apps || ''; el.hidden = !apps; });
}

/* ---------- Candidatures : tableau / Kanban, filtre par statut ---------- */

let uiAppsFilter = 'all';
function uiAppsView() {
  try { return localStorage.getItem('zcrt_apps_view') || 'table'; } catch (e) { return 'table'; }
}

function uiAppsList() {
  if (typeof offers === 'undefined') return [];
  return offers.filter(o => !['À examiner', 'À postuler', 'Ignorée'].includes(o.status || 'À examiner'));
}

function uiRenderApps() {
  const list = uiAppsList();
  const view = uiAppsView();
  document.querySelectorAll('[data-apps-view]').forEach(b => b.classList.toggle('active', b.dataset.appsView === view));
  const table = document.getElementById('appsTable');
  const board = document.getElementById('appsKanban');
  if (!table || !board) return;
  table.hidden = view !== 'table';
  board.hidden = view !== 'kanban';

  // Pastilles de filtre par statut, avec leur nombre.
  const bar = document.getElementById('appsFilters');
  if (bar) {
    const count = s => list.filter(o => o.status === s).length;
    const present = [...UI_APP_COLUMNS, 'Archivée'].filter(s => count(s));
    if (uiAppsFilter !== 'all' && !present.includes(uiAppsFilter)) uiAppsFilter = 'all';
    bar.innerHTML = `<button class="seg${uiAppsFilter === 'all' ? ' active' : ''}" data-apps-filter="all">Toutes <b>${list.length}</b></button>` +
      present.map(s => `<button class="seg${uiAppsFilter === s ? ' active' : ''}" data-apps-filter="${uiEsc(s)}">${ic(UI_STATUS[s].icon)}${uiEsc(s)} <b>${count(s)}</b></button>`).join('');
  }

  // Recherche rapide : entreprise, poste, lieu, date. Sans accents ni majuscules.
  // « Toutes » montre aussi les archivées (14/12/2026 : Ryan voyait 99 candidatures au lieu de 360).
  const uiNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const uiQ = uiNorm(document.getElementById('appsSearch')?.value || '').trim();
  document.querySelectorAll('#applicationRows tr[data-status]').forEach(tr => {
    const shown = uiAppsFilter === 'all' || tr.dataset.status === uiAppsFilter;
    tr.hidden = !shown || (!!uiQ && !uiNorm(tr.textContent).includes(uiQ));
  });

  if (view === 'kanban') {
    const cols = uiAppsFilter === 'all' ? UI_APP_COLUMNS : [uiAppsFilter];
    board.innerHTML = cols.map(s => {
      const items = list.filter(o => o.status === s)
        .sort((a, b) => String(b.appliedDate || '').localeCompare(String(a.appliedDate || '')));
      return `<div class="kcol s-${UI_STATUS[s].key}"><div class="kcol-head">${uiStatus(s)}<span class="kcount">${items.length}</span></div>
        <div class="kcol-body">${items.length ? items.map(o => `<article class="kcard">
          <div class="kcard-top">${uiLogo(o.company)}<div><h4>${uiEsc(o.title)}</h4><div class="muted small">${uiEsc(o.company)}</div></div></div>
          <div class="kcard-meta">${ic('pin')}${uiEsc(o.location || 'Lieu non précisé')}</div>
          <div class="kcard-meta">${ic('calendar')}Candidature : ${uiDay(o.appliedDate)}</div>
          <div class="kcard-actions">${uiStatusSelect(o, 'compact')}<button class="secondary small-btn" onclick="prep('${o.id}')">Préparer</button>${o.url ? `<a class="icon-link" href="${uiEsc(o.url)}" target="_blank" rel="noopener" title="Ouvrir l'annonce" aria-label="Ouvrir l'annonce">${ic('external')}</a>` : ''}</div>
        </article>`).join('') : '<div class="kempty">Aucune candidature</div>'}</div></div>`;
    }).join('');
  }
}

/* ---------- À postuler : liste des offres mises de côté ---------- */

function uiRenderQueue() {
  const rows = document.getElementById('queueRows');
  if (!rows || typeof pilotList !== 'function') return;
  const all = pilotList('queue');
  const list = typeof queueFiltered === 'function' ? queueFiltered() : all;
  // Filtres par métier, avec le nombre d'offres de chacun.
  const bar = document.getElementById('queueFilters');
  if (bar) {
    const current = queueCat();
    bar.hidden = !all.length || CATS.length < 2;
    bar.innerHTML = `<button class="seg${current === 'all' ? ' active' : ''}" data-queue-cat="all">Tous <b>${all.length}</b></button>`
      + CATS.map(c => `<button class="seg${current === c ? ' active' : ''}" data-queue-cat="${c}">${ic(CAT_INFO[c].icon)}${uiEsc(CAT_INFO[c].label)} <b>${all.filter(o => categoryOf(o) === c).length}</b></button>`).join('');
  }
  const summary = document.getElementById('queueSummary');
  const order = typeof queueSort === 'function' && queueSort() === 'date' ? 'les plus récentes en premier' : 'les plus adaptées à ton CV en premier';
  if (summary) summary.textContent = list.length ? list.length + ' offre(s) à postuler, ' + order + '.' : '';
  const start = document.getElementById('queueStart');
  if (start) start.disabled = !list.length;
  rows.innerHTML = list.length ? list.map(o => `<tr><td data-label="Poste"><div class="cell-job">${uiLogo(o.company)}<div><b>${uiEsc(o.title)}</b><span class="muted small">${uiEsc(o.company)}${o.location ? ' · ' + uiEsc(o.location) : ''}</span></div></div></td><td data-label="Publiée">${uiEsc(uiAge(o))}</td><td data-label="Statut">${uiStatusSelect(o, 'compact')}</td><td><div class="row-actions"><button class="secondary small-btn" onclick="prep('${o.id}')">Préparer</button>${o.url ? `<a class="icon-link" href="${uiEsc(o.url)}" target="_blank" rel="noopener" title="Ouvrir l'annonce" aria-label="Ouvrir l'annonce">${ic('external')}</a>` : ''}</div></td></tr>`).join('')
    : `<tr class="empty-row"><td colspan="4">${uiEmpty('Rien à postuler pour le moment', 'Passe une offre en « À postuler » (touche A pendant le tri) pour la retrouver ici.')}</td></tr>`;
}

/* ---------- Initialisation ---------- */

function uiInit() {
  // Panneau de filtres repliable sur mobile.
  const toggle = document.getElementById('filtersToggle');
  const panel = document.getElementById('searchPanel');
  if (toggle && panel) toggle.onclick = () => {
    const open = panel.classList.toggle('filters-open');
    toggle.setAttribute('aria-expanded', open);
  };
  document.getElementById('activeFilters')?.addEventListener('click', e => {
    const b = e.target.closest('[data-clear]');
    if (b) uiClearFilter(b.dataset.clear);
  });
  ['q', ...UI_FILTERS.map(f => f[0])].forEach(id => document.getElementById(id)?.addEventListener('input', uiRefreshFilters));
  document.getElementById('resetFilters')?.addEventListener('click', () => setTimeout(uiRefreshFilters));

  // Vue des candidatures.
  document.querySelectorAll('[data-apps-view]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('zcrt_apps_view', b.dataset.appsView); } catch (e) {}
    uiRenderApps();
  });
  document.getElementById('queueFilters')?.addEventListener('click', e => {
    const b = e.target.closest('[data-queue-cat]');
    if (b) { store(nsKey('zcrt_queue_cat'), b.dataset.queueCat); uiRenderQueue(); }
  });

  const queueSortSelect = document.getElementById('queueSort');
  if (queueSortSelect && typeof queueSort === 'function') {
    queueSortSelect.value = queueSort();
    queueSortSelect.addEventListener('change', () => { store('zcrt_queue_sort', queueSortSelect.value); uiRenderQueue(); });
  }


  document.getElementById('appsSearch')?.addEventListener('input', uiRenderApps);
  document.getElementById('appsFilters')?.addEventListener('click', e => {
    const b = e.target.closest('[data-apps-filter]');
    if (b) { uiAppsFilter = b.dataset.appsFilter; uiRenderApps(); }
  });

  // Chaque nouveau rendu des listes met à jour compteurs, pastilles et Kanban.
  const jobs = document.getElementById('jobs');
  const rows = document.getElementById('applicationRows');
  const after = () => { uiRefreshCounts(); uiRenderApps(); };
  if (jobs) new MutationObserver(after).observe(jobs, { childList: true });
  if (rows) new MutationObserver(after).observe(rows, { childList: true });

  // Changement de page : retour en haut (utile sur mobile).
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' })));

  uiRefreshFilters();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', uiInit);
else uiInit();

/* Description d'une offre : un clic la déplie (texte complet, défilable), un second la replie. */
document.addEventListener('click', e => {
  const p = e.target.closest('.job-main > p');
  if (!p || String(getSelection && getSelection()).trim()) return;
  const open = p.classList.toggle('open');
  p.title = open ? 'Cliquer pour replier' : 'Cliquer pour lire la suite';
  if (open) p.scrollTop = 0;
});

/* Recherche complémentaire sur d'autres sites, pré-remplie selon le métier affiché. */
const ELSEWHERE_QUERIES = {
  stock: 'magasinier cariste préparateur de commandes',
  preparation: 'préparateur de commandes',
  encadrement: 'chef de rayon',
  aeroport: 'agent de piste',
  tri: 'agent de tri',
  rayon: 'employé libre service mise en rayon',
  vente: 'vendeur conseiller de vente',
};
const ELSEWHERE_SITES = {
  hellowork: q => 'https://www.hellowork.com/fr-fr/emploi/recherche.html?k=' + encodeURIComponent(q) + '&l=' + encodeURIComponent('Île-de-France'),
  indeed: q => 'https://fr.indeed.com/jobs?q=' + encodeURIComponent(q) + '&l=' + encodeURIComponent('Île-de-France') + '&sort=date',
};

function searchElsewhere(site) {
  const cat = typeof activeCategory !== 'undefined' ? activeCategory : 'stock';
  const q = (document.getElementById('q')?.value || '').trim() || ELSEWHERE_QUERIES[cat] || ELSEWHERE_QUERIES.stock;
  window.open(ELSEWHERE_SITES[site](q), '_blank', 'noopener');
  return false;
}
