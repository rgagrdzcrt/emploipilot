/* RGRD · habillage « Quai » — gabarits et comportements propres au profil de Ryan.
 *
 * Actif seulement si QUAI (profiles.js, design: 'quai') : ZCRT n'est pas concerné.
 * Chargé avant app.js : app.js, ui.js et pilot.js appellent les gabarits ci-dessous
 * (carte d'offre en étiquette, sections ★ cœur / bonnes pistes / repli, fenêtre de tri,
 * file de candidature en trois étapes). Le reste se branche au chargement de la page :
 * onglets Accueil et Plus sur téléphone, barre latérale en groupes sur ordinateur,
 * bloc « À surveiller », thème Auto / Clair / Sombre. Styles : quai.css.
 */

/* ---------- Gabarits appelés par app.js, ui.js et pilot.js ---------- */

/** Titre affiché : sans « H/F », sans contrat en tête, sans majuscules partout (le titre exact reste en infobulle). */
/* ---------- Titre court (13/12/2026) : seulement le métier ----------
 * Retire le contrat, la durée, les dates, les références, le lieu, le nom de l'entreprise, les accroches
 * (« Devenez… », « … au sein de… ») et les doublons masculin / féminin. Le titre complet reste en infobulle. */
const QT_NOISE = [
  /\([^()]*\b(?:cdi|cdd|int[ée]rim|alternance|stage|temps (?:plein|partiel)|mois|an)\b[^()]*\)/gi,
  /\b(?:cdi|cdd|int[ée]rim|alternance|stage)(?:\s+(?:de\s+)?\d+\s*(?:mois|ans?|semaines?))?\b/gi,
  /\b\d+\s*mois\b/gi,
  /\b(?:avant|puis|vers)\s*$/gi,
  /\b(?:temps\s+(?:plein|partiel)|full[- ]time|part[- ]time)\b/gi,
  /\b(?:du|le|à partir du)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+au\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?/gi,
  /\b(?:r[ée]f(?:[ée]rence)?\.?)\s*:?\s*[\w-]*\d[\w-]*/gi,
  /\b[A-Z]{1,4}\d{3,}\b/g,
  /\s+(?:à|a)\s+[A-ZÉÎ][\w'’-]*(?:[\s-]+(?:[A-ZÉÎ][\w'’-]*|le|la|les|en|sur|sous|de|du|d'))*(?:\s+dans le \d{2})?(?=\s*(?:[-–|,(]|$))/g,
  /\s+dans le \d{2}\b/gi,
  /\(\s*\d{2,5}\s*\)/g,
  /\b(?:paris|[iî]le[- ]de[- ]france|idf)\s*\d{0,2}\s*$/gi,
  /\b(?:urgent|nous recrutons|on recrute|recrute)\b\s*!?/gi,
];
const QT_COMMON = /^(?:logisti|stock|gestion|approvision|responsable|coordinat|technici|entrep|[ée]quipe|magasin|r[ée]ception|exp[ée]di|mati[èe]re|premi[èe]re|produit|fini|flux|projet|adjoint|achat|op[ée]ration|charg|support|service|client|commande|transport|supply|chain|retail|luxe|composant|tissu|d[ée]veloppement|durable|entreposage|pi[èe]ce|rechange|automobile|r[ée]serv|polyvalent|fiabilit|optimisation|contr[ôo]l|assistant|agent|employ|op[ée]rateur|technique|communication|showroom|pharmaceut|activit|marchandise|accueil|p[ôo]le|secteur|manutention|pr[ée]parat|cariste|inventaire|reverse|junior|senior|commercial|chef|r[ée]f[ée]rent|maintenance|qualit|s[ée]curit|planning|ordonnanc|distribution|transit|fret|colis|tri\b|vente|rayon|caisse|h[ôo]te|conseill)/i;
const QT_TAIL = /\s+(?:au sein (?:de|du|des|d')|pour (?:une?|le|la|les|l'|des|notre|nos|son|ses)\b|chez\b|dans le cadre\b|afin de\b|bas[ée]e? (?:à|a)\b|sur (?:le|la) site\b|site\b).*$/i;
function quaiTitle(t, company) {
  const full = cleanTitle(t);
  let s = ' ' + full + ' ';
  if (company && company.length > 2) {
    const co = company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp('(^|[\\s(\\-–|])' + co + '(?=[\\s)\\-–|,]|$)', 'gi'), '$1');
  }
  QT_NOISE.forEach(re => { s = s.replace(re, ' '); });
  // Doublon masculin / féminin : « Magasinier / Magasinière » → « Magasinier ».
  s = s.replace(/\b(([A-Za-zÀ-ÿ]{4})[A-Za-zÀ-ÿ]*)\s*\/\s*\2[A-Za-zÀ-ÿ]*\b/gi, '$1');
  let parts = s.split(/\s+[-–|:]\s+|\s*\|\s*|\s+[-–]\s*$|^\s*[-–]\s+/)
    .map(x => x.replace(/\(\s*\)/g, ' ').replace(/[\s,;:/–-]+$/g, '').replace(/^[)\s,;:/–-]+/g, '').replace(/\s{2,}/g, ' ').trim())
    .map(x => ((x.match(/\(/g) || []).length > (x.match(/\)/g) || []).length ? x + ')' : x))
    .filter(x => x && !/^(?:devenez|rejoignez|venez|postulez|h\/f|f\/h)\b/i.test(x));
  // Segment de tête sans métier et très court (enseigne, « Specialist ») : écarté s'il y a mieux après.
  while (parts.length > 1 && !JOB_WORD_RE.test(parts[0]) && parts[0].split(' ').length <= 2 && parts.slice(1).some(x => JOB_WORD_RE.test(x))) parts.shift();
  parts = [parts[0], ...parts.slice(1).filter(x => JOB_WORD_RE.test(x))].filter(Boolean);
  parts = parts.map(x => x.replace(QT_TAIL, '').trim()).filter(Boolean);
  let out = parts[0] || '';
  if (parts[1] && parts[1].length <= 32 && (out + parts[1]).length <= 50) out += ' · ' + parts[1];
  // Majuscule À Chaque Mot → minuscules pour les mots courants du métier seulement (pas les noms propres).
  out = out.split(' ').map((w, i) => (i && QT_COMMON.test(w) && /^[A-ZÀ-Ý][a-zà-ÿ'’()-]+$/.test(w) ? w.toLowerCase() : w)).join(' ');
  if (out.length > 54) out = out.slice(0, 52).replace(/\s+\S*$/, '') + '…';
  out = out.trim();
  if (out.length < 3) out = full;
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : String(t || '');
}

/* ---------- Points clés de l'annonce (13/12/2026) ----------
 * Le texte de l'annonce n'est jamais réécrit : on en relève le salaire, les horaires, la date de début,
 * l'expérience et les permis, affichés en puces et surlignés dans le texte. */
const QK_FACTS = [
  { k: 'pay', icon: 'tag', re: /(?:\d{1,3}(?:[ \u00a0.]\d{3})+|\d+)(?:[,.]\d{1,2})?\s*(?:k\s*)?(?:€|euros?\b|eur\b)(?:\s*(?:brut|net)s?)?(?:\s*(?:\/|par|de l')\s*(?:h(?:eure)?|mois|an(?:n[ée]e)?)\b)?(?:\s*(?:brut|net)s?)?|\bsmic\b(?:\s*\+\s*\d+\s*%)?/gi,
    skip: /(?:apport|capital|chiffre d.affaires|\bca\b|budget|financ|investiss)[^.]{0,30}$/i },
  { k: 'hours', icon: 'clock', re: /\b(?:de\s+)?\d{1,2}\s?h(?:\d{2})?\s*(?:à|-|–)\s*\d{1,2}\s?h(?:\d{2})?(?![\w])|\b(?:[1-3]\d)(?:[,.]\d+)?\s?h(?:eures?)?\s?(?:\/|par)\s?semaine\b|\b(?:[1-3]\d)(?:[,.]\d+)?\s?h(?:eures?)?\s?hebdo(?:madaires?)?\b|\b3\d(?:[,.]\d+)?\s?h(?:eures?)?(?![\w/])|\btemps\s+(?:plein|partiel)\b|\bdu lundi au (?:vendredi|samedi|dimanche)\b|\b(?:horaires?|travail)\s+(?:de\s+)?(?:jour|journ[ée]e|nuit|matin)\b|\b(?:en\s+)?2\s?[x×]\s?8\b/gi },
  { k: 'start', icon: 'calendar', re: /\bd[èe]s que possible\b|\b(?:poste\s+)?(?:à pourvoir\s+)?imm[ée]diatement\b|\b(?:démarrage|début|prise de poste|à partir du)\s*:?\s*(?:le\s+)?(?:\d{1,2}(?:er)?\s+[a-zéû]+|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|imm[ée]diat\w*|asap)/gi },
  { k: 'exp', icon: 'user', re: /\b(?:\d+|un|une|deux|trois)\s*(?:à\s*\d+\s*)?ans?\s+(?:minimum\s+)?d.exp[ée]rience\b|\bpremi[èe]re\s+exp[ée]rience\b|\bd[ée]butant(?:\(e\)|e)?s?\s+accept[ée](?:\(e\)|e)?s?\b|\bsans\s+exp[ée]rience\b/gi },
  { k: 'req', icon: 'check', re: /\bcaces\s*(?:r\s?\d{3})?(?:\s*(?:cat[ée]gorie\s*)?\d(?:\s*[,/et-]+\s*\d)*)?|\bpermis\s+[bc]\b/gi },
  { k: 'perk', icon: 'zap', re: /\btickets?[- ]restaurants?\b|\b13(?:e|ème|eme)\s+mois\b|\bprimes?\s+(?:de\s+)?(?:fin d.ann[ée]e|vacances|transport|panier|annuelle|d.int[ée]ressement|sur objectifs)\b|\bmutuelle\b|\bremise\s+(?:du\s+)?personnel\b/gi },
];

/** Relevés dans le texte : [{k, icon, start, end, text}], sans chevauchement, dans l'ordre du texte. */
function quaiFacts(text) {
  const t = String(text || ''), found = [];
  QK_FACTS.forEach(f => {
    f.re.lastIndex = 0;
    let m;
    while ((m = f.re.exec(t))) {
      if (!m[0].trim()) { f.re.lastIndex++; continue; }
      if (f.skip && f.skip.test(t.slice(Math.max(0, m.index - 40), m.index))) continue;
      found.push({ k: f.k, icon: f.icon, start: m.index, end: m.index + m[0].length, text: m[0].trim() });
    }
  });
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  return found.filter((f, i) => !found.slice(0, i).some(g => f.start < g.end && g.start < f.end));
}

/** Puces : un relevé par type (le premier rencontré), quatre au plus. */
function quaiFactChips(facts) {
  const seen = new Set(), chips = [];
  facts.forEach(f => {
    if (seen.has(f.k) || chips.length >= 4) return;
    seen.add(f.k);
    const txt = f.text.replace(/\s*eur\b/i, ' €').replace(/\s*euros?\b/i, ' €').replace(/\s{2,}/g, ' ');
    chips.push(`<span class="q-fact q-fact-${f.k}">${ic(f.icon)}${esc(txt.charAt(0).toUpperCase() + txt.slice(1))}</span>`);
  });
  return chips.length ? `<div class="q-facts">${chips.join('')}</div>` : '';
}

/** Texte de l'annonce, intact, avec les relevés surlignés et les intitulés (« Missions : ») en gras. */
function quaiMarked(text, facts, from = 0) {
  let out = '', at = from;
  const plain = s => esc(s).replace(/((?:^|[.!?·•\-–]\s*|\s)(?:vos |tes |les |nos )?(?:missions?(?: principales)?|profil(?: recherché)?|horaires?|rémunération|salaire|avantages?|compétences?|qualités?|le poste|votre rôle|description du poste|lieu de travail|type de contrat|contrat)\s*:)/gi, '<b>$1</b>');
  facts.filter(f => f.start >= from).forEach(f => {
    out += plain(text.slice(at, f.start)) + `<mark class="q-hl q-hl-${f.k}">${esc(text.slice(f.start, f.end))}</mark>`;
    at = f.end;
  });
  return out + plain(text.slice(at));
}

/** Description de la carte : replié, l'extrait part des missions quand l'annonce commence par la
 * présentation de l'entreprise ; déplié (clic), le texte complet. Rien n'est réécrit. */
function quaiDesc(o) {
  const text = String(o.notes || '');
  if (!text.trim()) return '<p>Pas de description.</p>';
  const facts = quaiFacts(text);
  const m = /(?:^|[.!?:·•]\s*|\s)((?:vos |tes |les |ses )?missions?\b|en tant que\b|le poste\b|votre r[ôo]le\b|vous (?:serez|aurez|assurez|êtes chargé))/i.exec(text);
  const cut = m && m.index > 90 ? m.index + m[0].indexOf(m[1]) : 0;
  const full = quaiMarked(text, facts);
  const body = cut ? `<span class="q-ex">… ${quaiMarked(text, facts, cut).replace(/^\s+/, '')}</span><span class="q-full">${full}</span>` : full;
  return quaiFactChips(facts) + `<p title="Cliquer pour lire la suite">${body}</p>`;
}

/** Adéquation au CV : jauge en dix cases et score sur 100. */
function quaiFit(score) {
  const lvl = score >= 60 ? ' hi' : score < 30 ? ' lo' : '';
  return `<span class="q-fit${lvl}" title="Adéquation avec ton CV : ${score} sur 100"><span class="q-fit-l">CV</span>`
    + `<span class="q-bar" style="--p:${Math.max(0, Math.min(100, score))}%"></span><b>${score}</b></span>`;
}

const QUAI_GROUPS = { coeur: '★ Cœur de cible', bon: 'Bonnes pistes', repli: 'Repli' };

/** Titre de section avant la première offre de chaque niveau (liste triée par adéquation seulement). */
function quaiGroup(list, i) {
  if (!TIERS || hiddenView || document.getElementById('sortMode')?.value !== 'score') return '';
  const t = tierOf(list[i]);
  if (i && tierOf(list[i - 1]) === t) return '';
  let n = 0;
  for (let k = i; k < list.length && tierOf(list[k]) === t; k++) n++;
  return `<div class="q-grp q-grp-${t}" role="heading" aria-level="3">${QUAI_GROUPS[t] || t}<b>${n}</b></div>`;
}

/** Carte d'offre en étiquette : l'offre en haut ; sur le talon, l'adéquation, le statut et « Préparer ». */
function quaiCard(o) {
  const st = o.status || 'À examiner', nw = uiIsNew(o), sec = sectorOf(o), why = hiddenReason(o);
  const tier = TIERS ? tierOf(o) : 'bon';
  const key = sec && ((ACTIVE_PROFILE.tiers || {}).coeurSectors || {})[sec];
  const when = o.date ? fmtDate(o.date) : o.updated ? 'Mise à jour le ' + fmtDate(o.updated) : 'Date à vérifier';
  const adzuna = o.source === 'Adzuna' || (o.sources || []).includes('Adzuna');
  return `<article class="job q-card q-${tier}${nw ? ' is-new' : ''}" data-cat="${categoryOf(o)}" data-status="${esc(st)}"><div class="job-main">`
    + `<div class="q-top">${tierBadge(o)}${nw ? '<span class="badge-new">Nouveau</span>' : ''}${o.demo ? '<span class="pill">Exemple fictif</span>' : ''}`
    + `<span class="m-date${nw ? ' fresh' : ''}" title="${esc(when)}">${uiAge(o)}</span></div>`
    + `<h3 title="${esc(o.title)}">${esc(quaiTitle(o.title, o.company))}</h3>`
    + `<div class="q-co">${uiLogo(o.company)}<div class="q-co-t"><b>${esc(o.company)}</b>`
    + (sec ? `<span class="q-sector${key ? ' key' : ''}">${key ? ic(sec === 'sante' ? 'health' : 'warehouse') : ''}${esc(sectorLabel(sec))}</span>` : '')
    + `</div></div><div class="job-meta"><span>${ic('pin')}${esc(o.location || 'Lieu non précisé')}</span>`
    + quaiTravel(o)
    + quaiVagueBadge(o) + uiContract(o.contract) + repeatBadge(o) + quaiSentBadge(o)
    + (why ? `<span class="hidden-why">${ic('eyeoff')}Masquée : ${esc(why)}</span>` : '')
    + `</div>${quaiDesc(o)}`
    + (adzuna ? '<div class="job-tags"><a class="source-credit" href="https://www.adzuna.fr/" target="_blank" rel="noopener">Adzuna</a></div>' : '')
    + `</div><div class="job-side">${quaiFit(score(o))}${uiStatusSelect(o)}`
    + `<button class="prep-main" onclick="prep('${o.id}')">Préparer${ic('arrow')}</button></div></article>`;
}

/** Trajet : les lignes à prendre (« RER E › RER A › M14 ») aux couleurs des lignes, le temps au survol ;
 * le temps seul tant que les lignes ne sont pas encore calculées (14/12/2026). */
function quaiTravel(o) {
  const lines = Array.isArray(o.trajetLignes) ? o.trajetLignes.filter(l => l && l.n) : null;
  if (!lines || typeof o.trajetMin !== 'number') return travelLabel(o) ? `<span class="travel">${ic('route')}${esc(uiTravel(o))}</span>` : '';
  const title = `≈ ${o.trajetMin} min en transports`;
  if (!lines.length) return `<span class="travel q-route" title="${esc(title)}">${ic('route')}À pied</span>`;
  const color = v => (/^#[0-9A-F]{6}$/i.test(v || '') ? v : '');
  const kind = n => (/^M\d/.test(n) ? 'metro' : /^RER /.test(n) ? 'rer' : /^T\d/.test(n) ? 'tram' : /^Bus /.test(n) ? 'bus' : 'train');
  return `<span class="travel q-route" title="${esc(title)}">` + lines.map(l => {
    const bg = color(l.bg), fg = color(l.fg);
    return `<i class="q-line q-line-${kind(l.n)}"${bg ? ` style="--lb:${bg}${fg ? `;--lf:${fg}` : ''}"` : ''}>${esc(l.n)}</i>`;
  }).join('<span class="q-route-sep" aria-hidden="true">›</span>') + '</span>';
}

/** Tri et file : fermer, rang, métier parcouru, avancement, puis l'offre. */
function quaiPilotHead(o, cat, total) {
  const n = pilot.i + 1, label = pilot.mode === 'triage' ? 'Tri' : pilot.single ? 'Préparer' : 'File';
  return `<div class="pilot-head q-head"><button class="ghost icon-btn q-close" data-act="close" aria-label="Fermer (Échap)" title="Fermer (Échap)">${ic('x')}</button>`
    + `<span class="q-count">${label}${pilot.single ? '' : ` · ${n} / ${total}`}</span>${pilotCatPill(cat)}</div>`
    + (pilot.single ? '' : `<div class="q-progress" role="progressbar" aria-label="Avancement" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n}"><i style="width:${Math.round(n / Math.max(1, total) * 100)}%"></i></div>`)
    + `<div class="q-tags">${tierBadge(o)}${sectorBadge(o)}${repeatBadge(o)}${quaiVagueBadge(o)}${quaiSentBadge(o)}</div>`
    + `<h2 title="${esc(o.title)}">${esc(quaiTitle(o.title, o.company))}</h2><div class="job-meta">${metaLine(o).replace(/<span class="travel">[\s\S]*?<\/span>/, () => quaiTravel(o))}</div>`;
}

/** Tri : Annuler et Ouvrir au-dessus ; Ignorer, Plus tard et À postuler sous le pouce. */
function quaiTriageActions() {
  return '<p class="swipe-hint">Glisse à droite pour garder, à gauche pour ignorer</p>'
    + `<div class="pilot-actions q-actions"><div class="q-sub">`
    + `<button class="ghost" data-act="undo"${pilot.undo.length ? '' : ' disabled'}><kbd>←</kbd>${ic('undo')}Annuler</button>`
    + `<button class="ghost" data-act="open"><kbd>O</kbd>Ouvrir l’annonce${ic('external')}</button></div>`
    + `<div class="q-main"><button class="secondary" data-act="ignore"><kbd>X</kbd>${ic('x')}Ignorer</button>`
    + `<button class="secondary q-later" data-act="skip"><kbd>→</kbd>Plus tard</button>`
    + `<button class="q-go" data-act="apply"><kbd>A</kbd>${ic('check')}À postuler</button></div></div>`;
}

/** Tri : la description s'ouvre sur les missions quand l'annonce les annonce par un titre. */
const QUAI_MISSIONS_RE = /^(?:vos |les |votre |principales |description (?:du|de la) )?(?:missions?|responsabilit|activit|poste\b)/i;
function quaiAfterTriage(card) {
  const notes = card.querySelector('.pilot-notes');
  if (!notes) return;
  const blocks = [...notes.querySelectorAll('h4, p, li')];
  const h = blocks.find(x => QUAI_MISSIONS_RE.test(x.textContent.trim()));
  if (h && h !== blocks[0]) notes.scrollTop = Math.max(0, h.offsetTop - notes.offsetTop - 6);
}

/** File : la candidature en trois étapes, « Candidature envoyée » en bas. */
function quaiQueueBody(head, o, cv, chips) {
  const noUrl = o.url ? '' : ' disabled title="Pas de lien pour cette offre"';
  return `${head}<ol class="q-steps">`
    + `<li><span class="q-sn">1</span><div class="q-step"><div class="q-step-h"><b>Relis ta lettre</b>`
    + `<span class="q-cv" title="CV à joindre">${ic('file')}${cv ? esc(cv) : 'CV à définir dans Critères'}</span></div>`
    + `<textarea id="pilotLetter" rows="9" aria-label="Lettre de motivation">${esc(fillTemplate(o))}</textarea></div></li>`
    + `<li><span class="q-sn">2</span><div class="q-step"><b>Copie tes infos</b><div class="pilot-chips">`
    + `<button class="chip" data-copy="__letter">${ic('file')}Lettre</button>${chips || '<span class="small muted">Renseigne « Mes infos » dans Critères.</span>'}</div></div></li>`
    + `<li><span class="q-sn">3</span><div class="q-step"><b>Postule sur le site</b><div class="q-row">`
    + `<button data-act="go"><kbd>Entrée</kbd>${ic('external')}Ouvrir l’annonce + copier la lettre</button>`
    + `<button class="secondary" data-act="pdf" title="Pour les annonces qui demandent la lettre en fichier"><kbd>P</kbd>${ic('download')}Lettre en PDF</button>`
    + `<button class="ghost" data-act="open"${noUrl}><kbd>O</kbd>Ouvrir sans copier</button></div></div></li></ol>`
    + `<div class="pilot-actions q-actions"><div class="q-sub">`
    + `<button class="ghost" data-act="undo"${pilot.undo.length ? '' : ' disabled'}><kbd>←</kbd>${ic('undo')}Annuler</button>`
    + `<span class="q-sub-r"><button class="ghost" data-act="skip"><kbd>→</kbd>Plus tard</button>`
    + `<button class="ghost q-danger" data-act="ignore"><kbd>X</kbd>${ic('trash')}Supprimer</button></span></div>`
    + `<button class="q-go q-wide" data-act="sent"><kbd>Espace</kbd>${ic('check')}Candidature envoyée</button></div>`;
}

/** Tri ou file terminés : ce qui a été fait, puis la suite logique. */
function quaiPilotDone(total) {
  const triage = pilot.mode === 'triage', s = total > 1 ? 's' : '';
  return `<div class="pilot-head q-head"><button class="ghost icon-btn q-close" data-act="close" aria-label="Fermer (Échap)" title="Fermer (Échap)">${ic('x')}</button>`
    + `<span class="q-count">${triage ? 'Tri' : 'File'}${total ? ` · ${total} / ${total}` : ''}</span><span></span></div>`
    + (total ? '<div class="q-progress done"><i style="width:100%"></i></div>' : '')
    + `<div class="empty q-done">${ic(triage ? 'check' : 'send', 'empty-ic')}`
    + `<strong>${total ? (triage ? 'Tout est trié' : 'File terminée') : 'Rien à traiter pour le moment'}</strong>`
    + `<span>${total ? `${total} offre${s} traitée${s}.` : triage ? 'Les nouvelles offres arrivent avec la prochaine collecte.' : 'Pendant le tri, garde une offre (glisse à droite) pour la retrouver ici.'}</span>`
    + (triage ? '<button class="q-go" data-act="toqueue">Passer à la file</button>' : '<button class="secondary" data-act="close">Fermer</button>')
    + (pilot.undo.length ? `<button class="ghost" data-act="undo">${ic('undo')}Annuler la dernière action</button>` : '')
    + '</div>';
}

/* ---------- Page : téléphone (Accueil, Plus) et ordinateur (barre latérale, panneau du jour) ---------- */

const QUAI_SMALL = window.matchMedia ? matchMedia('(max-width: 900px)') : { matches: false };

function quaiStored(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }

/** Thème : « auto » suit le réglage du téléphone et n'enregistre rien. */
function quaiThemePref() { const t = quaiStored('zcrt_theme'); return t === 'light' || t === 'dark' ? t : 'auto'; }
function quaiSetTheme(pref) {
  try { if (pref === 'auto') localStorage.removeItem('zcrt_theme'); else localStorage.setItem('zcrt_theme', pref); } catch (e) { /* stockage indisponible */ }
  const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  applyTheme(dark ? 'dark' : 'light');
  quaiThemeMark();
}
function quaiThemeSeg() {
  return '<div class="q-seg" role="radiogroup" aria-label="Apparence">' + [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']]
    .map(([v, l]) => `<button type="button" role="radio" data-theme-pref="${v}">${l}</button>`).join('') + '</div>';
}
function quaiThemeMark() {
  const p = quaiThemePref();
  document.querySelectorAll('[data-theme-pref]').forEach(b => { const on = b.dataset.themePref === p; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
}

/** Onglet ouvert par un bouton ajouté ici (même logique que les onglets d'app.js). */
function quaiActivate(b) {
  document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.section').forEach(x => x.classList.toggle('active', x.id === b.dataset.tab));
  const t = document.getElementById('pageTitle');
  if (t && b.dataset.tab === 'more') t.textContent = 'Plus';
}

/** Vue courante (accueil, offres ou nom de l'onglet) : quai.css s'en sert sur téléphone. */
function quaiSetView(b) {
  document.documentElement.dataset.view = b.dataset.tab === 'dashboard' ? (b.dataset.view || 'offers') : b.dataset.tab;
}

function quaiNav() {
  const nav = document.querySelector('.nav');
  const offers = nav.querySelector('[data-tab="dashboard"]');
  offers.dataset.view = 'offers';
  const make = (tab, view, icon, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'q-only-sm';
    b.dataset.tab = tab;
    if (view) b.dataset.view = view;
    b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${icon}"/></svg><span>${label}</span>`;
    b.addEventListener('click', () => quaiActivate(b));
    return b;
  };
  const home = make('dashboard', 'home', 'home', 'Accueil');
  const more = make('more', '', 'grid', 'Plus');
  more.insertAdjacentHTML('beforeend', '<b class="nav-count" data-nav-count="more" hidden></b>');
  nav.append(home, more);
  ['Travail', 'Outils', 'Réglages'].forEach((t, i) => nav.insertAdjacentHTML('beforeend', `<span class="q-sec q-sec-${i + 1}" aria-hidden="true">${t}</span>`));
  nav.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) quaiSetView(b); });
  // Téléphone : l'appli s'ouvre sur l'accueil. Ordinateur : Accueil et Plus n'existent pas (barre latérale).
  if (QUAI_SMALL.matches) { quaiActivate(home); quaiSetView(home); } else quaiSetView(offers);
  QUAI_SMALL.addEventListener?.('change', e => {
    const active = nav.querySelector('[data-tab].active');
    if (!e.matches && active && active.classList.contains('q-only-sm')) offers.click();
  });
}

/** En-tête : bouton de synchro (téléphone) à côté du bouton de thème. Sur l'accueil, l'en-tête devient un
 * bandeau (13/12/2026) : date, salutation, phrase du moment, pastilles et grand logo à droite. */
function quaiTop() {
  document.querySelector('.top-actions')?.insertAdjacentHTML('afterbegin',
    '<button class="ghost icon-btn q-syncbtn" id="qSyncBtn" type="button" data-state="off" aria-label="Synchro"><svg class="ic" aria-hidden="true"><use href="#i-cloud"/></svg></button>');
  document.getElementById('qSyncBtn')?.addEventListener('click', () => quaiGo('export'));
  const top = document.querySelector('.top'), text = top?.querySelector('.top-text');
  if (!text) return;
  text.insertAdjacentHTML('afterbegin', '<p class="q-hero-kick" id="qHeroKick"></p>');
  text.insertAdjacentHTML('beforeend', '<p class="q-hero-line" id="qHeroLine"></p><div class="q-hero-cta" id="qHeroCta"></div><div class="q-hero-chips" id="qHeroChips"></div>');
  // Boutons du bandeau : ils déclenchent les tuiles « À trier » et « À postuler » (aucune logique propre).
  top.addEventListener('click', e => {
    const b = e.target.closest('[data-qhero]');
    if (!b) return;
    if (b.dataset.qhero === 'triage') document.getElementById('triageBtn')?.click();
    else quaiGo(b.dataset.qhero === 'queue' ? 'queue' : 'applications');
  });
  top.insertAdjacentHTML('beforeend', '<div class="q-hero-art" aria-hidden="true"><span class="q-ring q-ring-1"></span><span class="q-ring q-ring-2"></span>'
    + `<span class="q-spark q-spark-1"></span><span class="q-spark q-spark-2"></span><span class="q-spark q-spark-3"></span><span class="brand-mark q-logo q-logo-xl">${quaiLogoSvg()}</span></div>`);
}

/** Toutes les candidatures envoyées, archivées comprises (12/12/2026 : envoyées avant le 13/12 passées en « Archivée »). */
function quaiAppsTotal() {
  return typeof offers === 'undefined' ? 0 : offers.filter(o => [...UI_APP_COLUMNS, 'À relancer', 'Archivée'].includes(o.status)).length;
}

/** Prochaine collecte (collect.yml : à 7 min de chaque heure multiple de 3, en UTC), à l'heure de Paris. */
function quaiNextCollect(now = new Date()) {
  const d = new Date(now);
  d.setUTCMinutes(7, 0, 0);
  while (d <= now || d.getUTCHours() % 3) d.setUTCHours(d.getUTCHours() + 1);
  return d.getHours() + ' h';
}

/** Bandeau d'accueil : phrase selon le moment (objectif atteint, offres à trier, candidatures à envoyer). */
function quaiHeroHtml() {
  const s = n => (n > 1 ? 's' : '');
  const triage = pilotList('triage'), queue = pilotList('queue').length;
  const today = new Date().toLocaleDateString('sv-SE');
  const done = offers.filter(o => o.appliedDate === today).length, goal = dayGoalOf();
  const left = Math.max(0, goal - done);
  const line = done >= goal ? 'Objectif du jour atteint, bravo ! Tout le reste, c’est du bonus.'
    : triage.length ? `<b>${triage.length}</b> nouvelle${s(triage.length)} offre${s(triage.length)} à trier.`
    : queue ? `Tout est trié. <b>${queue}</b> candidature${s(queue)} t’attend${queue > 1 ? 'ent' : ''} : encore <b>${left}</b> pour l’objectif du jour.`
    : `Tout est à jour. Les prochaines offres arrivent vers ${quaiNextCollect()}.`;
  const streak = typeof dayStreak === 'function' ? dayStreak() : 0;
  const week = dayHistory(7).reduce((n, d) => n + d.count, 0) + done;
  const next = offers.filter(o => o.status === 'Entretien' && o.interviewAt && new Date(o.interviewAt) > new Date())
    .sort((a, b) => String(a.interviewAt).localeCompare(String(b.interviewAt)))[0];
  const ivSoon = next && new Date(next.interviewAt) - Date.now() < 2 * 864e5
    ? `Entretien ${uiIvLabel(next.interviewAt)} chez <b>${esc(next.company || '')}</b> 💼 ` : '';
  const chips = [
    `<button type="button" class="q-hchip call" data-qcall>${ic('phone')}On m’appelle</button>`,
    streak >= 2 && `<span class="q-hchip fire" title="${streak} jours d’affilée avec au moins une candidature">${ic('flame')}${streak} jours de suite</span>`,
    `<span class="q-hchip" title="${week} candidature${s(week)} envoyée${s(week)} ces 7 derniers jours">${ic('send')}<b>${week}</b> en 7 jours</span>`,
    `<span class="q-hchip" title="Prochaine collecte d’offres">${ic('clock')}Collecte ${quaiNextCollect()}</span>`,
  ].filter(Boolean).join('');
  // Écran d'accueil (14/12/2026) : trois cartes qui mènent au tri, à « À postuler » et au Suivi, plus l'objectif du jour.
  const apps = quaiAppsTotal();
  const card = (go, cls, label, n, sub) => `<button type="button" class="q-launch ${cls}" data-qhero="${go}"><span class="q-launch-t">${label}</span>`
    + `<b>${n}</b><small>${sub}</small><span class="q-launch-go">${ic('arrow')}</span></button>`;
  const pct = Math.min(100, Math.round(done / Math.max(1, goal) * 100));
  const cta = `<div class="q-hgoal"><span>Objectif du jour</span><b>${done}<i> / ${goal}</i></b>`
    + `<span class="q-hgoal-bar"><i style="width:${pct}%"></i></span></div>`
    + card('triage', triage.length ? 'main' : '', 'Trier', triage.length, `offre${s(triage.length)} à trier`)
    + card('queue', triage.length ? '' : 'main', 'À postuler', queue, `candidature${s(queue)} à envoyer`)
    + card('apps', 'wide', 'Suivi', apps, `candidature${s(apps)} envoyée${s(apps)}`);
  return { line: ivSoon + line, chips, cta };
}

/** Plus rien à trier : un écran utile au lieu de « aucune offre ne correspond » (13/12/2026). */
function quaiAllSortedHtml() {
  const queue = pilotList('queue'), first = queue.slice(0, 6);
  const s = n => (n > 1 ? 's' : '');
  return `<div class="q-allset"><span class="q-allset-art" aria-hidden="true"><span class="brand-mark q-logo">${quaiLogoSvg()}</span><i>${ic('check')}</i></span>`
    + `<div class="q-allset-t"><strong>Tout est trié 🎉</strong><span>Tu as passé en revue toutes les nouvelles offres. Les suivantes arrivent avec la collecte de ${quaiNextCollect()}.</span>`
    + (queue.length ? `<div class="q-allset-act"><button type="button" class="ok" data-qgo="pilot">Postuler aux ${queue.length} offre${s(queue.length)}${ic('arrow')}</button></div>` : '')
    + '</div></div>'
    + (first.length ? `<div class="q-grp q-grp-queue" role="heading" aria-level="3">À postuler en attendant<b>${queue.length}</b></div>${first.map(quaiCard).join('')}`
      + (queue.length > first.length ? `<button type="button" class="secondary q-allset-more" data-qgo="queue">Voir les ${queue.length} offres à postuler${ic('arrow')}</button>` : '') : '');
}

/** Filtres « Publication » et « Contrat » en pastilles ; les menus d'origine restent la source (app.js). */
function quaiFilters() {
  const box = document.getElementById('filtersBox');
  if (!box) return;
  const group = (id, label, names) => {
    const field = document.getElementById(id)?.closest('.field');
    if (!field) return;
    const chips = [...field.querySelector('select').options].map(o => `<button type="button" class="q-fchip" data-for="${id}" data-v="${esc(o.value)}" aria-pressed="false">${esc(names[o.value] || o.textContent)}</button>`);
    field.insertAdjacentHTML('beforebegin', `<div class="q-fgroup" role="group" aria-label="${label}"><span class="q-flabel">${label}</span><div class="q-fchips">${chips.join('')}</div></div>`);
    field.classList.add('q-fhide');
  };
  group('freshness', 'Publication', { all: 'Toutes', 1: '24 h', 7: '7 jours', 30: '30 jours' });
  group('contract', 'Contrat', { all: 'Tous' });
  box.addEventListener('click', e => {
    const b = e.target.closest('.q-fchip');
    const select = b && document.getElementById(b.dataset.for);
    if (!select) return;
    select.value = b.dataset.v;
    select.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function quaiMarkFilters() {
  document.querySelectorAll('.q-fchip').forEach(b => {
    const on = document.getElementById(b.dataset.for)?.value === b.dataset.v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
}

/** Colonne « Aujourd'hui » plus haute que l'écran : elle défile avec la page puis s'arrête en bas de l'écran. */
function quaiRailTop() {
  const rail = document.querySelector('#dashboard > .pilot-bar');
  if (rail) rail.style.top = Math.min(24, innerHeight - rail.offsetHeight - 16) + 'px';
}

/** Barre latérale (ordinateur) : état de la synchro et thème en bas. */
function quaiSide() {
  const side = document.querySelector('.side');
  if (!side) return;
  side.insertAdjacentHTML('beforeend', `<div class="q-side-foot"><p class="q-sync" data-state="off"><span class="q-dot"></span><span class="q-sync-t"></span></p>${quaiThemeSeg()}</div>`);
  const note = side.querySelector('.side-note');
  if (note) side.querySelector('.q-side-foot').append(note);
}

/** Accueil : libellés des tuiles, répartition des niveaux, bloc « À surveiller ». */
function quaiHome() {
  const bar = document.querySelector('.pilot-bar');
  if (!bar) return;
  bar.insertAdjacentHTML('afterbegin', '<span class="q-rail-h">Aujourd’hui</span>');
  const tags = bar.querySelectorAll('.tile-tag');
  // Libellés en phrase, avec une pastille de couleur (13/12/2026 : moins « robot » que « 01 · À TRIER »).
  const chip = (icon, tone) => `<span class="q-chip ${tone}">${ic(icon)}</span>`;
  if (tags[0]) tags[0].innerHTML = chip('inbox', 'violet') + 'À trier';
  if (tags[1]) tags[1].innerHTML = chip('send', 'coral') + 'À postuler';
  bar.querySelector('#triageBtn .count')?.insertAdjacentHTML('afterend', '<span class="q-mix" id="qMix" aria-hidden="true" hidden></span>');
  bar.querySelector('#queueBtn .tile-name')?.insertAdjacentHTML('afterend', '<span class="tile-sub" id="qQueueSub" hidden></span>');
  const label = bar.querySelector('.goal-label');
  if (label) label.innerHTML = chip('target', 'green') + 'Objectif du jour';
  const days = document.createElement('div');
  days.className = 'q-days';
  days.innerHTML = `<div class="q-days-top"><span class="q-days-h">${chip('calendar', 'blue')}Tes derniers jours</span></div>`
    + '<div class="q-days-cols" id="qDays"></div><p class="q-days-sum" id="qDaysSum"></p>';
  bar.querySelector('#goalBox')?.after(days);
  const watch = document.createElement('div');
  watch.className = 'q-watch';
  watch.innerHTML = `<span class="q-watch-h">${chip('bell', 'amber')}À surveiller</span><div class="q-list" id="qWatch"></div>`;
  const sync = bar.querySelector('.sync-state');
  if (sync) bar.insertBefore(watch, sync); else bar.append(watch);
  watch.addEventListener('click', e => {
    const iv = e.target.closest('[data-iv-open]');
    if (iv) return ivAsk(iv.dataset.ivOpen);
    const b = e.target.closest('[data-go]');
    if (b) quaiGo(b.dataset.go);
  });
}

/** Liste des offres : lien « Masquées » (remplace la case de compteurs). */
function quaiResults() {
  document.querySelector('.results-tools')?.insertAdjacentHTML('afterbegin',
    `<button type="button" class="ghost q-hidden" id="qHidden" hidden>${ic('eyeoff')}Masquées <b>0</b></button>`);
  document.getElementById('qHidden')?.addEventListener('click', () => document.getElementById('statExcludedCard')?.click());
  const q = document.getElementById('q');
  if (q) q.placeholder = 'Poste, entreprise, ville…';
  document.getElementById('jobs')?.addEventListener('click', e => {
    const b = e.target.closest('[data-qgo]');
    if (b) b.dataset.qgo === 'pilot' ? document.getElementById('queueBtn')?.click() : quaiGo(b.dataset.qgo);
  });
  // Mention de bas de page au nom du profil (le texte d'origine dit « ZCRT »).
  const foot = document.querySelector('.footer');
  if (foot) foot.textContent = foot.textContent.replace('ZCRT', ACTIVE_PROFILE.brand);
}

/** Onglet Plus (téléphone) : ce qui ne tient pas dans la barre du bas. */
function quaiMore() {
  const main = document.querySelector('.main');
  if (!main) return;
  const other = otherProfile();
  const row = (go, icon, t, s, extra = '') => `<button type="button" class="q-li" data-go="${go}"><span class="q-ico">${ic(icon)}</span>`
    + `<span class="q-li-t"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span>${extra}${ic('chev', 'q-chev')}</button>`;
  const sec = document.createElement('section');
  sec.id = 'more';
  sec.className = 'section q-more';
  sec.innerHTML = (other ? `<div class="q-profile"><span class="brand-mark q-logo" aria-hidden="true">${quaiLogoSvg()}</span>`
      + `<span class="q-li-t"><b>${ACTIVE_PROFILE.name}</b><small>${ACTIVE_PROFILE.tag || ''}</small></span>`
      + `<button type="button" class="secondary" onclick="switchProfile()">Passer à ${other.name}</button></div>` : '')
    + '<h2 class="q-h">Cet appareil</h2><div class="q-list">'
    + row('export', 'cloud', 'Synchro téléphone et PC', '', '<span class="q-sync q-sync-mini" data-state="off"><span class="q-dot"></span><span class="q-sync-t"></span></span>')
    + row('backup', 'download', 'Sauvegarde', 'Télécharger ou importer un fichier JSON')
    + `<div class="q-li q-li-static"><span class="q-ico">${ic('moon')}</span><span class="q-li-t"><b>Apparence</b></span>${quaiThemeSeg()}</div></div>`
    + '<h2 class="q-h">Outils</h2><div class="q-list">'
    + row('lettre', 'file', 'Générateur de lettre', 'À partir du texte d’une annonce')
    + (ACTIVE_PROFILE.mails ? row('mails', 'inbox', 'Mails triés', 'Réponses, entretiens et refus', '<b class="nav-count" data-nav-count="mails" hidden></b>') : '')
    + '</div><h2 class="q-h">Recherche</h2><div class="q-list">'
    + row('profile', 'sliders', 'Critères de recherche', 'Métiers, mots-clés, entreprises exclues')
    + row('types', 'eyeoff', 'Types de postes masqués', 'Avec le nombre d’offres concernées')
    + '</div><h2 class="q-h">Candidature</h2><div class="q-list">'
    + row('infos', 'user', 'Mes infos', 'Copiées en un geste dans Préparer')
    + row('tpl', 'file', 'Modèles de lettre et CV', 'Un modèle par métier')
    + row('goal', 'target', 'Objectif', 'Candidatures par jour, plafond conseillé à 60')
    + '</div>';
  main.insertBefore(sec, main.querySelector('.footer'));
  sec.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) quaiGo(b.dataset.go); });
}

/** Raccourcis de l'accueil et de l'onglet Plus. */
function quaiGo(dest) {
  const tab = t => document.querySelector(`.nav [data-tab="${t}"]`)?.click();
  const reach = sel => setTimeout(() => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 380);
  const apps = filter => { uiAppsFilter = filter; tab('applications'); uiRenderApps(); };
  ({
    entretiens: () => apps('Entretien'),
    backup: () => { tab('export'); reach('#downloadData'); },
    types: () => { tab('profile'); reach('#jobTypes'); },
    infos: () => { tab('profile'); reach('#info_prenom'); },
    tpl: () => { tab('profile'); reach('#tplGrid'); },
    goal: () => { tab('profile'); reach('#goalInput'); },
  }[dest] || (() => tab(dest)))();
}

/** Bloc « À surveiller » : entretiens à venir, datés (ou « Date à ajouter »), le plus proche en premier. */
function quaiWatchHtml() {
  const soon = Date.now() - 3 * 3600e3; // un entretien reste affiché 3 h après son heure
  const talks = offers.filter(o => o.status === 'Entretien')
    .map(o => ({ o, t: o.interviewAt ? new Date(o.interviewAt).getTime() : Infinity }))
    .filter(x => !(x.t < soon))
    .sort((a, b) => a.t - b.t);
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  return talks.length
    ? talks.map(({ o, t }) => `<button type="button" class="q-li" data-iv-open="${o.id}"><span class="q-ico talk">${ic('calendar')}</span>`
      + `<span class="q-li-t"><b>${t < Infinity ? 'Entretien ' + uiIvLabel(o.interviewAt) : 'Entretien : date à ajouter'}</b>`
      + `<small>${esc(o.company || '')} · ${esc(quaiTitle(o.title, o.company))}</small></span>${ic('chev', 'q-chev')}</button>`).join('')
    : `<p class="q-calm">${ic('check')}Aucun entretien prévu : place aux candidatures.</p>`;
}

/** Historique des jours : une colonne par jour (7 derniers jours, jusqu'à hier), hauteur selon le nombre de
 * candidatures, trait pointillé à l'objectif de la journée ; résumé hier, avant-hier et moyenne. */
function quaiDaysHtml() {
  const list = dayHistory(7);
  const goal = dayGoalOf();
  const top = Math.max(goal, ...list.map(d => d.count)) * 1.15; // marge : le trait d'objectif reste visible
  const s = n => (n > 1 ? 's' : '');
  const cols = list.map(d => {
    const day = new Date(d.date + 'T12:00:00');
    const wd = d.ago === 1 ? 'hier' : day.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
    const when = d.ago === 1 ? 'hier' : d.ago === 2 ? 'avant-hier' : 'le ' + day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const level = d.count >= goal ? 'full' : d.count >= goal / 2 ? 'good' : d.count ? 'some' : 'none';
    const h = d.count ? Math.max(10, Math.round(d.count / top * 100)) : 4;
    // Case au style du calendrier du Suivi (14/12/2026) : jour de la semaine au-dessus, date et nombre dans la case.
    return `<div class="q-day ${level}${d.ago === 1 ? ' yday' : ''}" title="${d.count} candidature${s(d.count)} ${when}">`
      + `<small>${wd}</small><span class="q-cal-d ${level}" style="--h:${h}%"><i>${day.getDate()}</i>${d.count ? `<b>${d.count}</b>` : ''}</span></div>`;
  }).join('');
  const total = list.reduce((n, d) => n + d.count, 0);
  const at = ago => list.find(d => d.ago === ago).count;
  return {
    cols: `<div class="q-days-grid" style="--goal:${Math.round(goal / top * 100)}%">${cols}</div>`,
    sum: `Hier <b>${at(1)}</b> · avant-hier <b>${at(2)}</b> · <b>${total}</b> en 7 jours, soit <b>${Math.round(total / 7)}</b> par jour`,
  };
}

/** Après chaque rendu : répartition des niveaux, « À surveiller », historique des jours, compteurs et surtitre. */
function quaiRefresh() {
  if (typeof offers === 'undefined' || typeof render !== 'function') return;
  const mix = document.getElementById('qMix');
  if (mix && TIERS) {
    const by = { coeur: 0, bon: 0, repli: 0 };
    pilotList('triage').forEach(o => { by[tierOf(o)]++; });
    const total = by.coeur + by.bon + by.repli;
    mix.hidden = !total;
    mix.innerHTML = ['coeur', 'bon', 'repli'].map(t => (by[t] ? `<i class="q-mix-${t}" style="flex:${by[t]}"></i>` : '')).join('');
    mix.title = `${by.coeur} cœur de cible · ${by.bon} bonnes pistes · ${by.repli} repli`;
  }
  // « À postuler » : dont ★ cœur de cible, comme la tuile « À trier » (14/12/2026).
  const qsub = document.getElementById('qQueueSub');
  if (qsub && TIERS) {
    const n = pilotList('queue').filter(o => tierOf(o) === 'coeur').length;
    qsub.textContent = n ? `★ ${n} cœur de cible` : '';
    qsub.hidden = !n;
  }
  const watch = document.getElementById('qWatch');
  if (watch) watch.innerHTML = quaiWatchHtml();
  const days = document.getElementById('qDays');
  if (days) {
    const h = quaiDaysHtml();
    days.innerHTML = h.cols;
    document.getElementById('qDaysSum').innerHTML = h.sum;
  }
  const hidden = document.getElementById('qHidden');
  if (hidden) {
    const n = (document.getElementById('statExcluded')?.textContent || '0').trim();
    hidden.querySelector('b').textContent = n;
    hidden.hidden = n === '0' || hiddenView;
  }
  const mails = document.querySelector('.nav [data-nav-count="mails"]');
  document.querySelectorAll('[data-nav-count="more"]').forEach(el => { el.textContent = mails?.textContent || ''; el.hidden = !mails || mails.hidden; });
  const eyebrow = document.querySelector('.top .eyebrow');
  const day = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const session = (document.getElementById('goalSession')?.textContent || '').toLowerCase();
  const kick = day.charAt(0).toUpperCase() + day.slice(1) + (session ? ' · ' + session : '');
  if (eyebrow) eyebrow.textContent = kick;
  const heroLine = document.getElementById('qHeroLine');
  if (heroLine) {
    const h = quaiHeroHtml();
    document.getElementById('qHeroKick').textContent = kick;
    heroLine.innerHTML = h.line;
    document.getElementById('qHeroChips').innerHTML = h.chips;
    const cta = document.getElementById('qHeroCta');
    if (cta) cta.innerHTML = h.cta;
  }
  // Rien à trier et aucun filtre : écran « Tout est trié » avec les premières offres à postuler.
  const jobs = document.getElementById('jobs');
  const plain = ['q', 'zone', 'freshness', 'sector', 'contract', 'status'].every(id => { const v = document.getElementById(id)?.value; return !v || v === 'all'; });
  if (jobs && offers.length && !hiddenView && plain && jobs.querySelector(':scope > .empty')) {
    jobs.innerHTML = quaiAllSortedHtml();
    const count = document.getElementById('resultCount');
    if (count) count.textContent = '';
  }
  const month = document.getElementById('qMonth');
  if (month) month.innerHTML = quaiMonthHtml();
  quaiMarkFilters();
  quaiRailTop();
}

/** Synchro : état reporté sur le bouton de l'en-tête, la barre latérale et l'onglet Plus. */
function quaiSync(text, error) {
  const t = text || '';
  const state = error ? 'err' : /non activée|désactivée/i.test(t) ? 'off' : /…$/.test(t) ? 'busy' : 'ok';
  document.querySelectorAll('.q-sync').forEach(el => {
    el.dataset.state = state;
    const label = el.querySelector('.q-sync-t');
    if (label) label.textContent = el.classList.contains('q-sync-mini') ? ({ ok: 'Activée', off: 'Inactive', err: 'En échec', busy: 'En cours' })[state] : t;
  });
  const btn = document.getElementById('qSyncBtn');
  if (btn) {
    btn.dataset.state = state;
    btn.title = t;
    btn.setAttribute('aria-label', 'Synchro : ' + t);
    btn.querySelector('use')?.setAttribute('href', state === 'err' ? '#i-cloudx' : state === 'ok' ? '#i-cloudok' : '#i-cloud');
  }
}

/* ---------- 14/12/2026 : lieu à vérifier, déjà postulé, « On m'appelle », calendrier du mois ---------- */

/** Offre collectée dont le lieu n'est donné qu'au département (« Val-de-Marne (94) ») : ni distance ni trajet. */
function quaiVagueBadge(o) {
  if (!o.source || typeof o.km === 'number' || typeof o.trajetMin === 'number') return '';
  return `<span class="q-vague" title="L’annonce ne donne que le département : vérifie l’adresse avant de postuler.">${ic('pin')}Lieu à vérifier</span>`;
}

/** Même entreprise et même poste (titre court) déjà envoyés : la plus ancienne candidature. Index refait à chaque rendu. */
let quaiSentIndex = null;
function quaiSentKey(o) { return norm(o.company) + '|' + norm(quaiTitle(o.title, o.company)); }
function quaiAlreadySent(o) {
  if (o.appliedDate || !o.company) return null;
  if (!quaiSentIndex) {
    quaiSentIndex = new Map();
    offers.forEach(x => {
      if (!x.appliedDate || !x.company) return;
      const k = quaiSentKey(x), seen = quaiSentIndex.get(k);
      if (!seen || x.appliedDate < seen.appliedDate) quaiSentIndex.set(k, x);
    });
    setTimeout(() => { quaiSentIndex = null; });
  }
  const hit = quaiSentIndex.get(quaiSentKey(o));
  return hit && hit.id !== o.id ? hit : null;
}
function quaiSentBadge(o) {
  const hit = quaiAlreadySent(o);
  if (!hit) return '';
  const day = uiDay(hit.appliedDate), place = (hit.location || '').split(/[,(]/)[0].trim();
  // Même intitulé complet au même endroit : l'annonce est republiée. Sinon : poste voisin chez la même entreprise.
  const same = contentKey(hit) === contentKey(o);
  return `<span class="q-sent${same ? '' : ' near'}" title="${esc(`Candidature du ${day} chez ${hit.company} : ${hit.title}${place ? ', ' + place : ''}`)}">`
    + `${ic('check')}${same ? 'Déjà postulé le ' + day : `Poste proche postulé le ${day}${place && placeKey(hit.location) !== placeKey(o.location) ? ' (' + esc(place) + ')' : ''}`}</span>`;
}

/** « On m'appelle » : retrouver une candidature (archivées comprises) par entreprise, poste ou ville. */
const QUAI_CALL_STATUSES = ['Candidature envoyée', 'À relancer', 'Entretien', 'Refus', 'Archivée'];
function quaiCallOpen() {
  let m = document.getElementById('qCall');
  if (!m) {
    document.body.insertAdjacentHTML('beforeend', `<div class="modal q-call" id="qCall"><div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="qCallT">`
      + `<div class="panel-head"><h2 id="qCallT">${ic('phone')}Qui t’appelle ?</h2><button class="ghost icon-btn" type="button" data-qcall-close aria-label="Fermer">${ic('x')}</button></div>`
      + `<label class="search-box">${ic('search')}<input id="qCallQ" type="search" placeholder="Entreprise, poste ou ville…" autocomplete="off" aria-label="Rechercher une candidature"></label>`
      + '<div class="q-call-res" id="qCallRes" aria-live="polite"></div></div></div>');
    m = document.getElementById('qCall');
    m.addEventListener('click', e => {
      if (e.target === m || e.target.closest('[data-qcall-close]')) return m.classList.remove('open');
      const p = e.target.closest('[data-prep]');
      if (p) { m.classList.remove('open'); prep(p.dataset.prep); }
    });
    document.getElementById('qCallQ').addEventListener('input', quaiCallSearch);
  }
  document.getElementById('qCallQ').value = '';
  quaiCallSearch();
  m.classList.add('open');
  setTimeout(() => document.getElementById('qCallQ')?.focus(), 60);
}
function quaiCallPool() {
  return offers.filter(o => o.appliedDate || QUAI_CALL_STATUSES.includes(o.status));
}
function quaiCallSearch() {
  const raw = document.getElementById('qCallQ').value.trim(), box = document.getElementById('qCallRes');
  const pool = quaiCallPool(), words = raw.split(/\s+/).map(norm).filter(Boolean);
  if (!words.length) {
    box.innerHTML = `<p class="q-call-hint">Tape le nom que tu entends au téléphone : tu retrouves le poste, la date de ta candidature et l’annonce. <b>${pool.length}</b> candidatures, archivées comprises.</p>`;
    return;
  }
  const list = pool.filter(o => { const t = norm([o.company, o.title, o.location].join(' ')); return words.every(w => t.includes(w)); })
    .sort((a, b) => String(b.appliedDate || '').localeCompare(String(a.appliedDate || '')));
  box.innerHTML = list.length
    ? list.slice(0, 25).map(quaiCallRow).join('') + (list.length > 25 ? `<p class="q-call-hint">… et ${list.length - 25} autres : précise ta recherche.</p>` : '')
    : `<p class="q-call-hint">Aucune candidature pour « ${esc(raw)} ». Essaie une partie du nom seulement (« Randstad », « Adecco »…).</p>`;
}
function quaiCallRow(o) {
  const from = !o.archivedFrom || o.archivedFrom === 'À relancer' ? 'Candidature envoyée' : o.archivedFrom; // relances retirées le 12/12
  const st = o.status === 'Archivée' ? from + ', archivée' : o.status === 'À relancer' ? 'Candidature envoyée' : o.status || 'Candidature envoyée';
  const iv = o.status === 'Entretien' && o.interviewAt ? ` · entretien ${uiIvLabel(o.interviewAt)}` : '';
  return `<article class="q-call-item">${uiLogo(o.company)}<div class="q-call-t"><b>${esc(o.company || 'Entreprise ?')}</b><span>${esc(o.title || '')}</span>`
    + `<small>${ic('pin')}${esc(o.location || 'Lieu non précisé')}${o.contract ? ' · ' + esc(o.contract) : ''}</small>`
    + `<small>${ic('send')}Candidature du ${o.appliedDate ? uiDay(o.appliedDate) : '—'} · ${esc(st)}${esc(iv)}</small>`
    + `${quaiFactChips(quaiFacts(o.notes || ''))}</div><div class="q-call-act"><button type="button" class="secondary small-btn" data-prep="${o.id}">Lettre et détails</button>`
    + (o.url ? `<a class="icon-link" href="${esc(o.url)}" target="_blank" rel="noopener" title="Ouvrir l’annonce" aria-label="Ouvrir l’annonce">${ic('external')}</a>` : '')
    + '</div></article>';
}

/** Calendrier du mois (onglet Suivi) : une case par jour, couleur selon l'objectif du jour ; mois précédents. */
let quaiMonthShift = 0;
function quaiMonthHtml() {
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + quaiMonthShift, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const counts = new Map();
  offers.forEach(o => { if (o.appliedDate) counts.set(o.appliedDate, (counts.get(o.appliedDate) || 0) + 1); });
  const goal = dayGoalOf(), today = now.toLocaleDateString('sv-SE');
  let cells = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map(d => `<span class="q-cal-h">${d}</span>`).join('')
    + '<span class="q-cal-pad"></span>'.repeat((first.getDay() + 6) % 7);
  let total = 0, active = 0, best = 0, bestDay = 0;
  for (let d = 1; d <= last; d++) {
    const day = new Date(first.getFullYear(), first.getMonth(), d, 12), iso = day.toLocaleDateString('sv-SE'), n = counts.get(iso) || 0;
    total += n;
    if (n) active++;
    if (n > best) { best = n; bestDay = d; }
    const level = iso > today ? 'future' : n >= goal ? 'full' : n >= goal / 2 ? 'good' : n ? 'some' : 'none';
    cells += `<span class="q-cal-d ${level}${iso === today ? ' today' : ''}" title="${n} candidature${n > 1 ? 's' : ''} le ${day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}">`
      + `<i>${d}</i>${n ? `<b>${n}</b>` : ''}</span>`;
  }
  const name = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return `<div class="q-month-top"><button type="button" class="ghost icon-btn q-month-prev" data-month="-1" aria-label="Mois précédent">${ic('chev')}</button>`
    + `<h2>${name.charAt(0).toUpperCase() + name.slice(1)}</h2><button type="button" class="ghost icon-btn" data-month="1" aria-label="Mois suivant"${quaiMonthShift >= 0 ? ' disabled' : ''}>${ic('chev')}</button>`
    + `<span class="q-month-legend"><i class="some"></i>quelques-unes<i class="good"></i>moitié de l’objectif<i class="full"></i>objectif atteint</span></div>`
    + `<div class="q-cal">${cells}</div><p class="q-month-sum"><b>${total}</b> candidature${total > 1 ? 's' : ''} · <b>${active}</b> jour${active > 1 ? 's' : ''} actif${active > 1 ? 's' : ''}`
    + (best ? ` · record : <b>${best}</b> le ${bestDay}` : '') + '</p>';
}
function quaiMonth() {
  const sec = document.getElementById('applications');
  if (!sec) return;
  sec.insertAdjacentHTML('afterbegin', '<div class="panel q-month" id="qMonth"></div>');
  sec.querySelector('#qMonth').addEventListener('click', e => {
    const b = e.target.closest('[data-month]');
    if (!b || b.disabled) return;
    quaiMonthShift = Math.min(0, quaiMonthShift + Number(b.dataset.month));
    document.getElementById('qMonth').innerHTML = quaiMonthHtml();
  });
  // « Tes derniers jours » (accueil) mène au calendrier.
  document.querySelector('.q-days-top')?.insertAdjacentHTML('beforeend', '<button type="button" class="q-days-more" data-go="applications">Voir le mois</button>');
  document.querySelector('.q-days')?.addEventListener('click', e => { if (e.target.closest('.q-days-more')) quaiGo('applications'); });
  // Suivi : « On m'appelle » à côté de la recherche.
  document.querySelector('#applications .apps-actions')?.insertAdjacentHTML('afterbegin',
    `<button type="button" class="secondary" data-qcall>${ic('phone')}<span>On m’appelle</span></button>`);
  document.querySelector('.top-actions')?.insertAdjacentHTML('afterbegin',
    `<button class="ghost icon-btn q-callbtn" type="button" data-qcall aria-label="On m’appelle : retrouver une candidature" title="On m’appelle">${ic('phone')}</button>`);
  document.addEventListener('click', e => { if (e.target.closest('[data-qcall]')) quaiCallOpen(); });
}

/* ---------- Branchements (Quai seulement) ---------- */

if (QUAI) {
  // Accueil : un emoji selon l'heure (13/12/2026), série de jours avec une icône (fun.js appelle ces fonctions par leur nom).
  window.greeting = function () {
    const h = new Date().getHours();
    const name = (typeof profile !== 'undefined' && profile.infos && profile.infos.prenom) || ACTIVE_PROFILE.name;
    return (h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir') + ', ' + name
      + (h < 5 ? ' 🌙' : h < 12 ? ' ☀️' : h < 18 ? ' 👋' : ' ✨');
  };
  window.applyGreeting = function () {
    const title = document.getElementById('pageTitle');
    if (!title || !document.getElementById('dashboard')?.classList.contains('active')) return;
    if (QUAI_SMALL.matches && document.documentElement.dataset.view === 'offers') { title.textContent = 'Offres'; return; }
    // Prénom en italique à empattements (Instrument Serif), comme les titres des pages d'accueil (14/12/2026).
    const name = (typeof profile !== 'undefined' && profile.infos && profile.infos.prenom) || ACTIVE_PROFILE.name;
    title.innerHTML = esc(greeting()).replace(esc(name), `<em class="q-it">${esc(name)}</em>`);
  };
  // Onglet Suivi : total des candidatures (archivées comprises) au lieu des seules candidatures en cours (14/12/2026).
  const quaiBaseCounts = uiRefreshCounts;
  window.uiRefreshCounts = function () {
    quaiBaseCounts();
    const n = quaiAppsTotal();
    document.querySelectorAll('[data-nav-count="applications"]').forEach(el => { el.textContent = n || ''; el.hidden = !n; });
  };
  window.renderStreak = function () {
    const top = document.querySelector('#goalBox .goal-top');
    if (!top || typeof dayStreak !== 'function') return;
    let el = document.getElementById('goalStreak');
    if (!el) {
      el = document.createElement('span');
      el.id = 'goalStreak';
      el.className = 'goal-streak';
      top.insertBefore(el, top.querySelector('.goal-check'));
    }
    const n = dayStreak();
    el.hidden = n < 2;
    el.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-flame"/></svg>${n} j`;
    el.title = n + ' jours d’affilée avec au moins une candidature';
  };
  // Après chaque rendu (app.js et pilot.js appellent ces fonctions par leur nom).
  const quaiPilotBar = updatePilotBar;
  window.updatePilotBar = function () { quaiPilotBar.apply(this, arguments); quaiRefresh(); };
  const quaiSyncState = setSyncState;
  window.setSyncState = function (text, error) { quaiSyncState.apply(this, arguments); quaiSync(text, error); };

  document.addEventListener('DOMContentLoaded', () => {
    quaiNav();
    quaiTop();
    quaiSide();
    quaiHome();
    quaiResults();
    quaiFilters();
    quaiMonth();
    quaiMore();
    addEventListener('resize', quaiRailTop);
    quaiThemeMark();
    document.addEventListener('click', e => { const b = e.target.closest('[data-theme-pref]'); if (b) quaiSetTheme(b.dataset.themePref); });
    document.getElementById('themeToggle')?.addEventListener('click', quaiThemeMark);
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (quaiThemePref() === 'auto') quaiSetTheme('auto'); });
    const sync = document.getElementById('syncState');
    quaiSync(sync?.textContent, sync?.classList.contains('sync-error'));
    applyGreeting();
    quaiRefresh();
    uiRefreshCounts();
  });
}
