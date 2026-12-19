/* Nutri — navigation, rendu des pages et interactions.
   Vanilla JS, sans dépendance. Rendu par chaînes HTML + délégation d'événements. */

(function () {
  'use strict';

  const view = document.getElementById('view');
  const tbTitle = document.getElementById('tb-title');
  const tbLeft = document.getElementById('tb-left');
  const tbRight = document.getElementById('tb-right');
  const sheetRoot = document.getElementById('sheet-root');

  const DAYS = Store.DAYS;
  const MEALS = Store.MEALS;

  /* ============================ utilitaires ============================ */

  const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function n0(v) { return nf0.format(Math.round(v || 0)); }
  function n1(v) { return nf1.format(Math.round((v || 0) * 10) / 10); }

  function fmtDate(d, opts) {
    return new Intl.DateTimeFormat('fr-FR', opts || { day: 'numeric', month: 'long' }).format(d);
  }

  function macroLine(m) {
    return n0(m.kcal) + ' kcal · ' + n0(m.prot) + 'P ' + n0(m.gluc) + 'G ' + n0(m.lip) + 'L';
  }

  function macroCards(m, label) {
    return '<div class="macros">' +
      '<div class="macro k"><b>' + n0(m.kcal) + '</b><span>kcal</span></div>' +
      '<div class="macro p"><b>' + n0(m.prot) + '</b><span>prot.</span></div>' +
      '<div class="macro g"><b>' + n0(m.gluc) + '</b><span>gluc.</span></div>' +
      '<div class="macro l"><b>' + n0(m.lip) + '</b><span>lip.</span></div>' +
      '</div>' + (label ? '<div class="hint center">' + esc(label) + '</div>' : '');
  }

  // « pièce » → « pièces », mais on laisse « c. à s. » ou « g » tranquilles
  function plural(label, count) {
    if (count < 2) return label;
    if (/[\s.]/.test(label) || /s$/i.test(label)) return label;
    return label + 's';
  }

  // Quantité d'une ligne d'ingrédient : « 2 pièces (110 g) » ou « 150 g »
  function itemQty(it, ing) {
    if (!it.measure) return n1(Number(it.qty)) + ' ' + ing.unit;
    return n1(Number(it.qty)) + ' ' + plural(it.measure, Number(it.qty)) +
      ' <span class="badge-cat">(' + n0(Store.lineBase(it)) + ' ' + ing.unit + ')</span>';
  }

  // Nom et détail d'une entrée du planning, recette ou aliment seul (HTML échappé)
  function entryInfo(e) {
    const kcal = n0(Store.entryMacros(e).kcal) + ' kcal';
    if (e.ing) {
      const ing = Store.ingredient(e.ing);
      return ing ? { name: esc(ing.name), sub: itemQty(e, ing) + ' · ' + kcal }
                 : { name: '—', sub: 'aliment supprimé' };
    }
    const rec = Store.recipe(e.rid);
    const port = Number(e.port) || 1;
    return rec ? { name: esc(rec.name), sub: n1(port) + ' portion' + (port > 1 ? 's' : '') + ' · ' + kcal, rid: rec.id }
               : { name: '—', sub: 'recette supprimée' };
  }

  const GOALS = [['kcal', 'Calories', 'kcal'], ['prot', 'Protéines', 'g'], ['gluc', 'Glucides', 'g'], ['lip', 'Lipides', 'g']];

  // Barres de progression vers les objectifs définis dans Réglages
  function goalBars(m) {
    const goals = Store.state.settings.goals;
    return GOALS.filter(g => goals[g[0]] > 0).map(([k, label, unit]) =>
      '<div class="goal"><div class="goal-head"><span>' + label + '</span>' +
      '<span>' + n0(m[k]) + ' / ' + n0(goals[k]) + ' ' + unit + '</span></div>' +
      '<div class="progress"><i style="width:' + Math.min(100, m[k] / goals[k] * 100) + '%;background:var(--' + k + ')"></i></div></div>'
    ).join('');
  }

  function confirmAsk(msg) { return window.confirm(msg); }

  /* ============================ routeur ============================ */

  const Editor = { draft: null, isNew: false };

  function go(hash) { location.hash = hash; }

  function route() {
    const raw = (location.hash || '#/semaine').replace(/^#/, '');
    const parts = raw.split('/').filter(Boolean);
    return { name: parts[0] || 'semaine', arg: parts[1] || null, sub: parts[2] || null };
  }

  /* Le jour affiché fait foi pour la vue Jour ; la semaine affichée fait foi
     pour la vue Semaine et pour les courses. Les deux restent alignés. */
  let currentDate = new Date();
  let currentWeek = Store.weekKey(currentDate);
  let planningMode = 'jour';   // dernière vue du 1er onglet, pour y revenir

  function dayKeyOf(date) { return DAYS[(date.getDay() + 6) % 7][0]; }

  function isToday(date) {
    const n = new Date();
    return date.getFullYear() === n.getFullYear() && date.getMonth() === n.getMonth()
        && date.getDate() === n.getDate();
  }

  function render() {
    const r = route();
    tbLeft.innerHTML = '';
    tbRight.innerHTML = '';
    let html = '';

    switch (r.name) {
      case 'semaine':       planningMode = 'semaine'; html = pageSemaine(); break;
      case 'recettes':      html = pageRecettes(); break;
      case 'recette':       html = pageRecetteDetail(r.arg); break;
      case 'recette-edit':  html = pageRecetteEdit(); break;
      case 'courses':       html = pageCourses(); break;
      case 'reglages':      html = pageReglages(); break;
      case 'ingredients':   html = pageIngredients(); break;
      default:              planningMode = 'jour'; html = pageJour();
    }

    view.innerHTML = html;
    view.scrollTop = 0;
    window.scrollTo(0, 0);
    syncTabs(r.name);
  }

  function syncTabs(name) {
    const map = {
      jour: 'planning', semaine: 'planning',
      recettes: 'recettes', recette: 'recettes', 'recette-edit': 'recettes',
      courses: 'courses', reglages: 'reglages', ingredients: 'reglages'
    };
    const active = map[name] || 'planning';
    document.querySelectorAll('.tab').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === active);
    });
    // l'onglet Planning ramène sur la vue qu'on consultait
    const first = document.querySelector('.tab[data-tab="planning"]');
    if (first) first.setAttribute('href', '#/' + planningMode);
  }

  function setTop(title, left, right) {
    if (title && title.charAt(0) === '<') tbTitle.innerHTML = title;
    else tbTitle.textContent = title;
    tbLeft.innerHTML = left || '';
    tbRight.innerHTML = right || '';
  }

  // Bascule Jour / Semaine, affichée au centre de la barre du haut
  function segmented(mode) {
    return '<span class="seg">' +
      '<button data-act="mode-jour" class="' + (mode === 'jour' ? 'on' : '') + '">Jour</button>' +
      '<button data-act="mode-semaine" class="' + (mode === 'semaine' ? 'on' : '') + '">Semaine</button>' +
      '</span>';
  }

  /* ============================ page : jour ============================ */

  function pageJour() {
    const wk = Store.weekKey(currentDate);
    currentWeek = wk;
    const dk = dayKeyOf(currentDate);
    const w = Store.week(wk);
    const today = isToday(currentDate);

    const label = fmtDate(currentDate, { weekday: 'long', day: 'numeric', month: 'long' });
    const titled = label.charAt(0).toUpperCase() + label.slice(1);

    let html = '<div class="weeknav">' +
      '<button class="nav-btn" data-act="day-prev" aria-label="Jour précédent">‹</button>' +
      '<div class="label">' + esc(titled) +
        '<small>' + (today ? 'Aujourd\'hui' : esc(weekLabel(wk))) + '</small>' +
      '</div>' +
      '<button class="nav-btn" data-act="day-next" aria-label="Jour suivant">›</button>' +
      '</div>';

    const dm = Store.dayMacros(wk, dk);
    html += '<div class="card" style="padding:14px">' +
      macroCards(dm, dm.kcal > 0 ? 'total de la journée' : 'aucun repas planifié') + goalBars(dm) +
      '</div>';

    MEALS.forEach(([mk, mLabel]) => {
      const entries = w[dk][mk] || [];
      html += '<div class="section-title">' + mLabel + '</div><div class="card">';

      entries.forEach((e, i) => {
        const info = entryInfo(e);
        const inner = '<span class="title">' + info.name + '</span><span class="sub">' + info.sub + '</span>';
        html += '<div class="row static">' +
          (info.rid
            ? '<button class="grow rowbtn" data-act="day-entry" data-id="' + info.rid + '">' + inner + '</button>'
            : '<span class="grow">' + inner + '</span>') +
          '<button class="dots" data-act="meal-entry" data-day="' + dk + '" data-meal="' + mk + '" data-i="' + i + '" ' +
            'aria-label="Modifier ce repas">⋯</button>' +
          '</div>';
      });

      html += '<button class="row" data-act="meal-add" data-day="' + dk + '" data-meal="' + mk + '">' +
        '<span class="grow"><span class="title" style="color:var(--accent)">＋ Ajouter</span></span></button>';
      html += '</div>';
    });

    setTop(segmented('jour'),
      today ? '' : '<button class="tb-btn" data-act="day-today">Aujourd\'hui</button>',
      '');
    return html;
  }

  /* ============================ page : semaine ============================ */

  function weekLabel(key) {
    const mon = Store.mondayFromKey(key);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    const sameMonth = mon.getMonth() === sun.getMonth();
    const a = sameMonth ? String(mon.getDate()) : fmtDate(mon);
    return 'Semaine du ' + a + ' au ' + fmtDate(sun) + ' ' + sun.getFullYear();
  }

  const MEAL_SHORT = { pdj: 'P.déj', midi: 'Midi', coll: 'Coll.', soir: 'Soir' };

  function pageSemaine() {
    const wk = currentWeek;
    const today = Store.todayKeys();
    const w = Store.week(wk);

    let weekTotal = Store.zeroMacros();
    let daysWithFood = 0;
    DAYS.forEach(([dk]) => {
      const m = Store.dayMacros(wk, dk);
      if (m.kcal > 0) daysWithFood++;
      weekTotal = Store.addMacros(weekTotal, m);
    });

    let html = '<div class="weeknav">' +
      '<button class="nav-btn" data-act="week-prev" aria-label="Semaine précédente">‹</button>' +
      '<div class="label">' + esc(weekLabel(wk)) +
        (daysWithFood ? '<small>Ø ' + n0(weekTotal.kcal / daysWithFood) + ' kcal / jour rempli</small>'
                      : '<small>Aucun repas planifié</small>') +
      '</div>' +
      '<button class="nav-btn" data-act="week-next" aria-label="Semaine suivante">›</button>' +
      '</div>';

    DAYS.forEach(([dk, dLabel]) => {
      const date = Store.dateOfDay(wk, dk);
      const isToday = (wk === today.week && dk === today.day);
      const dm = Store.dayMacros(wk, dk);

      html += '<div class="card' + (isToday ? ' today' : '') + '">' +
        '<div class="day-head">' +
          '<span class="d-name">' + dLabel + '</span>' +
          '<span class="d-date">' + esc(fmtDate(date, { day: 'numeric', month: 'short' })) + '</span>' +
          (dm.kcal > 0 ? '<span class="d-macro macro-inline">' + macroLine(dm) + '</span>' : '') +
        '</div>';

      MEALS.forEach(([mk, mLabel]) => {
        const entries = w[dk][mk] || [];
        html += '<div class="meal">' +
          '<div class="m-label">' + MEAL_SHORT[mk] + '</div>' +
          '<div class="m-body">';

        entries.forEach((e, i) => {
          const info = entryInfo(e);
          html += '<button class="chip" data-act="meal-entry" data-day="' + dk + '" data-meal="' + mk + '" data-i="' + i + '">' +
            '<span class="c-name">' + info.name + '</span>' +
            '<span class="c-meta">' + info.sub + '</span>' +
            '</button>';
        });

        html += '<button class="add-meal" data-act="meal-add" data-day="' + dk + '" data-meal="' + mk + '" ' +
                'aria-label="Ajouter au ' + mLabel + '">＋ Ajouter</button>';
        html += '</div></div>';
      });

      html += '</div>';
    });

    setTop(segmented('semaine'), '', '<button class="tb-btn" data-act="week-menu">•••</button>');
    return html;
  }

  /* ============================ page : recettes ============================ */

  let recipeQuery = '';

  function pageRecettes() {
    const q = recipeQuery.trim().toLowerCase();
    const list = Store.recipes()
      .filter(r => !q || r.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

    let html = '<div class="search-wrap">' +
      '<input class="search" type="search" placeholder="Rechercher une recette" ' +
      'value="' + esc(recipeQuery) + '" data-act="recipe-search" autocomplete="off">' +
      '</div>';

    if (!Store.recipes().length) {
      html += '<div class="card"><div class="empty">' +
        '<h3>Aucune recette</h3>' +
        '<p>Crée ta première recette : ingrédients, quantités et préparation. Les macros se calculent toutes seules.</p>' +
        '<button class="btn primary" data-act="recipe-new">＋ Nouvelle recette</button>' +
        '</div></div>';
    } else if (!list.length) {
      html += '<div class="card"><div class="empty"><h3>Aucun résultat</h3></div></div>';
    } else {
      html += '<div class="card list">';
      list.forEach(r => {
        const mm = Store.recipeMacros(r);
        html += '<button class="row" data-act="recipe-open" data-id="' + r.id + '">' +
          '<span class="grow"><span class="title">' + esc(r.name) +
          (Store.isBlankRecipe(r) ? ' <span class="pill">à compléter</span>' : '') + '</span>' +
          '<span class="sub">' + (r.items || []).length + ' ingrédient' + ((r.items || []).length > 1 ? 's' : '') +
          ' · ' + r.portions + ' portions · ' + n0(mm.per.kcal) + ' kcal/portion</span></span>' +
          '<span class="chev">›</span></button>';
      });
      html += '</div>';
    }

    setTop('Recettes', '', '<button class="tb-btn strong" data-act="recipe-new">＋</button>');
    return html;
  }

  /* ============================ page : fiche recette ============================ */

  function pageRecetteDetail(id) {
    const rec = Store.recipe(id);
    if (!rec) { setTop('Recette'); return '<div class="card"><div class="empty"><h3>Recette introuvable</h3></div></div>'; }

    const mm = Store.recipeMacros(rec);
    let html = '<div class="card"><div style="padding:14px">' +
      '<div style="font-size:20px;font-weight:700;letter-spacing:-.3px;margin-bottom:2px">' + esc(rec.name) + '</div>' +
      '<div class="small muted" style="margin-bottom:12px">Pour ' + rec.portions + ' portions</div>' +
      macroCards(mm.per, 'par portion — total : ' + macroLine(mm.total)) +
      '</div></div>';

    html += '<div class="section-title">Ingrédients</div><div class="card list">';
    if (!(rec.items || []).length) {
      html += '<div class="empty small">Aucun ingrédient</div>';
    }
    (rec.items || []).forEach(it => {
      const ing = Store.ingredient(it.ing);
      if (!ing) return;
      html += '<div class="row static"><span class="grow"><span class="title">' + esc(ing.name) + '</span>' +
        '<span class="sub">' + n0(Store.lineMacros(it).kcal) + ' kcal</span></span>' +
        '<span class="small muted">' + itemQty(it, ing) + '</span></div>';
    });
    html += '</div>';

    if ((rec.steps || []).filter(s => s.trim()).length) {
      html += '<div class="section-title">Préparation</div><div class="card"><ol class="steps-read">';
      rec.steps.forEach(s => { if (s.trim()) html += '<li>' + esc(s) + '</li>'; });
      html += '</ol></div>';
    }

    html += '<div class="btn-row" style="margin-top:16px">' +
      '<button class="btn primary" data-act="recipe-plan" data-id="' + rec.id + '">Ajouter au planning</button>' +
      '</div>' +
      '<button class="btn block" data-act="recipe-duplicate" data-id="' + rec.id + '">Dupliquer</button>' +
      '<button class="btn block danger" data-act="recipe-delete" data-id="' + rec.id + '" style="margin-top:8px">Supprimer la recette</button>';

    setTop(rec.name,
      '<button class="tb-btn" data-act="back">‹ Recettes</button>',
      '<button class="tb-btn strong" data-act="recipe-edit" data-id="' + rec.id + '">Modifier</button>');
    return html;
  }

  /* ============================ page : édition recette ============================ */

  function pageRecetteEdit() {
    const d = Editor.draft;
    if (!d) { go('#/recettes'); return ''; }

    let html = '<div class="card">' +
      '<div class="field"><label>Nom de la recette</label>' +
      '<input type="text" value="' + esc(d.name) + '" data-act="draft-name" placeholder="Ex. Poulet curry-coco" autocomplete="off"></div>' +
      '<div class="field"><label>Nombre de portions</label>' +
      '<input type="number" inputmode="numeric" min="1" step="1" value="' + d.portions + '" data-act="draft-portions"></div>' +
      '</div>';

    html += '<div class="section-title">Ingrédients</div><div class="card">';
    if (!d.items.length) {
      html += '<div class="empty small" style="padding:22px">Aucun ingrédient pour l\'instant</div>';
    }
    d.items.forEach((it, i) => {
      const ing = Store.ingredient(it.ing);
      if (!ing) return;
      const opts = ['<option value=""' + (!it.measure ? ' selected' : '') + '>' + ing.unit + '</option>']
        .concat((ing.measures || []).map(m =>
          '<option value="' + esc(m.label) + '"' + (it.measure === m.label ? ' selected' : '') + '>' + esc(m.label) + '</option>'));
      html += '<div class="ing-row">' +
        '<span class="ing-name">' + esc(ing.name) + '<br><span class="ing-sub" data-kcal="' + i + '">' +
          n0(Store.lineMacros(it).kcal) + ' kcal</span></span>' +
        '<input class="qty" type="number" inputmode="decimal" step="any" min="0" value="' + it.qty + '" data-act="item-qty" data-i="' + i + '">' +
        '<select class="unit" data-act="item-measure" data-i="' + i + '">' + opts.join('') + '</select>' +
        '<button class="del" data-act="item-del" data-i="' + i + '" aria-label="Retirer">✕</button>' +
        '</div>';
    });
    html += '<button class="row" data-act="item-add"><span class="grow"><span class="title" style="color:var(--accent)">＋ Ajouter un ingrédient</span></span></button>';
    html += '</div>';

    html += '<div class="section-title">Préparation</div><div class="card">';
    d.steps.forEach((s, i) => {
      html += '<div class="step-row">' +
        '<span class="num">' + (i + 1) + '</span>' +
        '<textarea rows="2" data-act="step-text" data-i="' + i + '" placeholder="Étape ' + (i + 1) + '">' + esc(s) + '</textarea>' +
        '<button class="del" data-act="step-del" data-i="' + i + '" aria-label="Supprimer l\'étape">✕</button>' +
        '</div>';
    });
    html += '<button class="row" data-act="step-add"><span class="grow"><span class="title" style="color:var(--accent)">＋ Ajouter une étape</span></span></button>';
    html += '</div>';

    const mm = draftMacros();
    html += '<div class="section-title">Macros estimées</div>' +
      '<div class="card" style="padding:14px"><div id="draft-macros">' +
      macroCards(mm.per, 'par portion — total : ' + macroLine(mm.total)) + '</div></div>';

    setTop(Editor.isNew ? 'Nouvelle recette' : 'Modifier',
      '<button class="tb-btn" data-act="edit-cancel">Annuler</button>',
      '<button class="tb-btn strong" data-act="edit-save">Enregistrer</button>');
    return html;
  }

  function draftMacros() {
    const d = Editor.draft;
    const total = d.items.reduce((acc, it) => Store.addMacros(acc, Store.lineMacros(it)), Store.zeroMacros());
    const p = Math.max(1, Number(d.portions) || 1);
    return { total: total, per: Store.scaleMacros(total, 1 / p) };
  }

  function refreshDraftMacros() {
    const box = document.getElementById('draft-macros');
    if (!box) return;
    const mm = draftMacros();
    box.innerHTML = macroCards(mm.per, 'par portion — total : ' + macroLine(mm.total));
    Editor.draft.items.forEach((it, i) => {
      const node = document.querySelector('[data-kcal="' + i + '"]');
      if (node) node.textContent = n0(Store.lineMacros(it).kcal) + ' kcal';
    });
  }

  /* ============================ page : courses ============================ */

  function pageCourses() {
    const wk = currentWeek;
    const groups = Store.shoppingList(wk);

    let html = '<div class="weeknav">' +
      '<button class="nav-btn" data-act="week-prev" aria-label="Semaine précédente">‹</button>' +
      '<div class="label">' + esc(weekLabel(wk)) + '<small id="shop-count">' + shopCount(wk) + '</small></div>' +
      '<button class="nav-btn" data-act="week-next" aria-label="Semaine suivante">›</button>' +
      '</div>';

    html += '<div class="card"><button class="row" data-act="extra-add"><span class="grow">' +
      '<span class="title" style="color:var(--accent)">＋ Ajouter un article</span></span></button></div>';

    if (!groups.length) {
      html += '<div class="card"><div class="empty"><h3>Rien à acheter</h3>' +
        '<p>Ajoute un article : il se range tout seul dans son rayon.</p></div></div>';
    }

    groups.forEach(g => {
      html += '<div class="shop-group"><div class="section-title">' + esc(g.label) + '</div><div class="card">';
      g.extras.forEach(e => {
        html += '<div class="shop-row' + (e.checked ? ' done' : '') + '" role="checkbox" aria-checked="' + !!e.checked + '" ' +
          'data-act="extra-toggle" data-id="' + e.id + '">' +
          '<span class="box">✓</span>' +
          '<span class="s-name">' + esc(e.label) + '</span>' +
          '</div>';
        // article coché juste avant de quitter la page ou l'app
        if (e.checked) scheduleExtraRemoval(wk, e.id);
      });
      html += '</div></div>';
    });

    if (groups.length) {
      html += '<button class="btn block" data-act="shop-copy" style="margin-top:16px">Copier la liste</button>';
    }

    setTop('Courses', '', '');
    return html;
  }

  function shopCount(wk) {
    const left = Store.shoppingState(wk).extras.filter(e => !e.checked).length;
    return left ? left + ' article' + (left > 1 ? 's' : '') + ' à acheter' : 'Liste vide';
  }

  /* Un article coché disparaît après quelques secondes ; le décocher avant annule. */
  const SHOP_REMOVE_DELAY = 4000;
  const shopTimers = {};

  function scheduleExtraRemoval(wk, id) {
    if (shopTimers[id]) return;
    shopTimers[id] = setTimeout(function () {
      delete shopTimers[id];
      const ex = Store.shoppingState(wk).extras.find(x => x.id === id);
      if (!ex || !ex.checked) return;
      Store.removeExtra(wk, id);
      if (route().name !== 'courses' || currentWeek !== wk) return;
      // on retire la ligne sans redessiner la page, pour ne pas perdre le défilement
      const row = view.querySelector('.shop-row[data-id="' + id + '"]');
      if (!row) return;
      const group = row.closest('.shop-group');
      row.remove();
      if (!group.querySelector('.shop-row')) group.remove();
      if (!view.querySelector('.shop-row') && !sheetCtl) render();
    }, SHOP_REMOVE_DELAY);
  }

  function shoppingAsText() {
    let out = 'Courses — ' + weekLabel(currentWeek) + '\n';
    Store.shoppingList(currentWeek).forEach(g => {
      out += '\n' + g.label + '\n';
      g.extras.forEach(e => { out += (e.checked ? '[x] ' : '[ ] ') + e.label + '\n'; });
    });
    return out;
  }

  /* ============================ page : réglages ============================ */

  function relTime(ts) {
    if (!ts) return 'jamais';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'à l\'instant';
    if (s < 3600) return 'il y a ' + Math.round(s / 60) + ' min';
    if (s < 86400) return 'il y a ' + Math.round(s / 3600) + ' h';
    return 'le ' + fmtDate(new Date(ts), { day: 'numeric', month: 'short' });
  }

  function syncSection() {
    if (!Sync.enabled) {
      return '<div class="section-title">Synchronisation</div><div class="card list">' +
        '<button class="row" data-act="sync-setup"><span class="grow">' +
          '<span class="title">Synchroniser avec un autre téléphone</span>' +
          '<span class="sub">Désactivée — les données restent sur cet appareil</span></span>' +
          '<span class="chev">›</span></button></div>';
    }

    const st = Sync.status;
    const line = st === 'syncing' ? 'Synchronisation en cours…'
      : st === 'error' ? 'Échec : ' + Sync.lastError
      : 'Dernière synchro ' + relTime(Sync.lastSyncAt);

    return '<div class="section-title">Synchronisation</div><div class="card list">' +
      '<div class="row static"><span class="grow">' +
        '<span class="title">' + (st === 'error' ? '⚠︎ ' : '✓ ') + 'Active' +
        '</span><span class="sub" id="sync-line">' + esc(line) + '</span></span>' +
        '<span class="pill">' + esc(Sync.login || 'GitHub') + '</span></div>' +
      '<button class="row" data-act="sync-now"><span class="grow">' +
        '<span class="title" style="color:var(--accent)">Synchroniser maintenant</span></span></button>' +
      '<button class="row" data-act="sync-manage"><span class="grow">' +
        '<span class="title">Gérer la synchronisation</span>' +
        '<span class="sub">Gist secret · ' + esc(String(Sync.gistId).slice(0, 10)) + '…</span></span>' +
        '<span class="chev">›</span></button>' +
      '</div>';
  }

  function pageReglages() {
    const s = Store.state;
    const weeks = Object.keys(s.weeks).filter(k => Store.hasWeekContent(k)).length;

    const goals = GOALS.filter(g => s.settings.goals[g[0]] > 0)
      .map(([k, label, unit]) => n0(s.settings.goals[k]) + (k === 'kcal' ? ' kcal' : ' ' + unit + ' ' + label.toLowerCase()));

    let html = '<div class="section-title">Objectifs</div><div class="card list">' +
      '<button class="row" data-act="goals-edit"><span class="grow">' +
        '<span class="title">Objectifs quotidiens</span>' +
        '<span class="sub">' + (goals.length ? goals.join(' · ') : 'Aucun objectif défini') + '</span></span>' +
        '<span class="chev">›</span></button></div>' + syncSection();

    html += '<div class="section-title">Données</div><div class="card list">' +
      '<button class="row" data-act="goto-ingredients"><span class="grow">' +
        '<span class="title">Ingrédients</span>' +
        '<span class="sub">' + s.ingredients.length + ' ingrédients · macros pour 100 g/ml</span></span>' +
        '<span class="chev">›</span></button>' +
      '<div class="row static"><span class="grow"><span class="title">Recettes</span>' +
        '<span class="sub">' + s.recipes.length + ' enregistrée' + (s.recipes.length > 1 ? 's' : '') + '</span></span></div>' +
      '<div class="row static"><span class="grow"><span class="title">Semaines planifiées</span>' +
        '<span class="sub">' + weeks + ' avec au moins un repas</span></span></div>' +
      '</div>';

    html += '<div class="section-title">Sauvegarde</div><div class="card list">' +
      '<button class="row" data-act="export-file"><span class="grow"><span class="title">Exporter un fichier de sauvegarde</span>' +
        '<span class="sub">Enregistre un .json dans Fichiers / iCloud</span></span><span class="chev">›</span></button>' +
      '<button class="row" data-act="export-copy"><span class="grow"><span class="title">Copier les données</span>' +
        '<span class="sub">Dans le presse-papier, à coller où tu veux</span></span><span class="chev">›</span></button>' +
      '<button class="row" data-act="import-file"><span class="grow"><span class="title">Restaurer depuis un fichier</span>' +
        '<span class="sub">Remplace toutes les données actuelles</span></span><span class="chev">›</span></button>' +
      '<button class="row" data-act="import-paste"><span class="grow"><span class="title">Restaurer depuis un texte collé</span>' +
        '<span class="sub">Colle le contenu d\'une sauvegarde</span></span><span class="chev">›</span></button>' +
      '</div>';

    html += '<div class="hint">Les données sont stockées uniquement sur cet iPhone, dans le navigateur. ' +
      'Exporte une sauvegarde de temps en temps : effacer les données de Safari les supprimerait.</div>';

    html += '<div class="section-title">Zone sensible</div><div class="card list">' +
      '<button class="row" data-act="clear-week"><span class="grow"><span class="title" style="color:var(--danger)">Vider la semaine affichée</span>' +
        '<span class="sub">' + esc(weekLabel(currentWeek)) + '</span></span></button>' +
      '<button class="row" data-act="factory-reset"><span class="grow"><span class="title" style="color:var(--danger)">Tout réinitialiser</span>' +
        '<span class="sub">Recettes, planning et ingrédients personnalisés</span></span></button>' +
      '</div>';

    html += '<div class="hint center" style="margin-top:22px">Nutri · données locales · v1.2</div>';

    setTop('Réglages', '', '');
    return html;
  }

  /* ============================ page : ingrédients ============================ */

  let ingQuery = '';

  function pageIngredients() {
    const q = ingQuery.trim().toLowerCase();
    const list = Store.ingredients()
      .filter(i => !q || i.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

    let html = '<div class="search-wrap">' +
      '<input class="search" type="search" placeholder="Rechercher un ingrédient" ' +
      'value="' + esc(ingQuery) + '" data-act="ing-search" autocomplete="off"></div>';

    html += '<div class="card list">';
    if (!list.length) html += '<div class="empty small">Aucun résultat</div>';
    list.forEach(i => {
      html += '<button class="row" data-act="ing-edit" data-id="' + i.id + '">' +
        '<span class="grow"><span class="title">' + esc(i.name) + '</span>' +
        '<span class="sub">' + Store.catLabel(i.cat) + ' · ' + n0(i.kcal) + ' kcal · ' +
          n1(i.prot) + 'P ' + n1(i.gluc) + 'G ' + n1(i.lip) + 'L / 100 ' + i.unit + '</span></span>' +
        '<span class="chev">›</span></button>';
    });
    html += '</div>';

    setTop('Ingrédients',
      '<button class="tb-btn" data-act="back">‹ Réglages</button>',
      '<button class="tb-btn strong" data-act="ing-new">＋</button>');
    return html;
  }

  /* ============================ feuilles modales ============================ */

  let sheetCtl = null;

  function openSheet(opts) {
    closeSheet();
    const wrap = document.createElement('div');
    wrap.className = 'sheet-backdrop';
    wrap.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' +
      '<div class="grabber"></div>' +
      '<div class="sheet-head">' +
        '<h2>' + esc(opts.title) + '</h2>' +
        (opts.action ? opts.action : '') +
        '<button class="tb-btn" data-act="sheet-close">Fermer</button>' +
      '</div>' +
      '<div class="sheet-body"></div></div>';
    sheetRoot.appendChild(wrap);

    const body = wrap.querySelector('.sheet-body');
    const ctl = {
      el: wrap,
      body: body,
      refresh: function () { body.innerHTML = opts.render(); if (opts.onRender) opts.onRender(body); },
      close: closeSheet
    };
    ctl.refresh();
    wrap.addEventListener('click', e => { if (e.target === wrap) dismissSheet(); });
    sheetCtl = ctl;
    if (opts.onOpen) opts.onOpen(ctl);
    return ctl;
  }

  function closeSheet() {
    if (sheetCtl) { sheetCtl.el.remove(); sheetCtl = null; }
  }

  /* Fermeture à l'initiative de l'utilisateur : on redessine la page, sinon
     une modification faite dans la feuille (portions, par exemple) resterait
     invisible derrière. */
  function dismissSheet() {
    closeSheet();
    render();
  }

  /* --- sélection d'une recette pour un repas --- */

  let pickerQuery = '';
  let pickerMode = 'recettes';

  function openRecipePicker(dayKey, mealKey) {
    pickerQuery = '';
    pickerMode = mealKey === 'coll' ? 'aliments' : 'recettes';
    const slot = ' data-day="' + dayKey + '" data-meal="' + mealKey + '">';
    const tab = (mode, label) => '<button data-act="picker-mode" data-id="' + mode + '" class="' +
      (pickerMode === mode ? 'on' : '') + '">' + label + '</button>';
    const tabs = () => '<div class="center" style="padding-bottom:10px"><span class="seg">' +
      tab('recettes', 'Recettes') + tab('aliments', 'Aliments') + '</span></div>';

    const renderFoods = function () {
      const q = pickerQuery.trim().toLowerCase();
      const list = Store.ingredients()
        .filter(i => !q || i.name.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      let h = tabs() + '<div class="search-wrap"><input class="search" type="search" placeholder="Rechercher un aliment" ' +
        'value="' + esc(pickerQuery) + '" data-act="picker-search" autocomplete="off"></div><div class="card list">';
      if (!list.length) h += '<div class="empty small">Aucun résultat</div>';
      list.forEach(i => {
        h += '<button class="row" data-act="pick-food" data-id="' + i.id + '"' + slot +
          '<span class="grow"><span class="title">' + esc(i.name) + '</span>' +
          '<span class="sub">' + n0(i.kcal) + ' kcal / 100 ' + i.unit + '</span></span>' +
          '<span class="chev">＋</span></button>';
      });
      return h + '</div>';
    };

    const render = function () {
      if (pickerMode === 'aliments') return renderFoods();
      const q = pickerQuery.trim().toLowerCase();
      const list = Store.recipes()
        .filter(r => !q || r.name.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      let h = tabs() + '<div class="search-wrap"><input class="search" type="search" placeholder="Rechercher" ' +
        'value="' + esc(pickerQuery) + '" data-act="picker-search" autocomplete="off"></div>';
      if (!Store.recipes().length) {
        h += '<div class="empty"><h3>Aucune recette</h3><p>Crée d\'abord une recette dans l\'onglet Recettes.</p></div>';
        return h;
      }
      h += '<div class="card list">';
      if (!list.length) h += '<div class="empty small">Aucun résultat</div>';
      list.forEach(r => {
        const per = Store.recipeMacros(r).per;
        h += '<button class="row" data-act="pick-recipe" data-id="' + r.id + '" data-day="' + dayKey + '" data-meal="' + mealKey + '">' +
          '<span class="grow"><span class="title">' + esc(r.name) + '</span>' +
          '<span class="sub">' + n0(per.kcal) + ' kcal / portion</span></span>' +
          '<span class="chev">＋</span></button>';
      });
      h += '</div>';
      return h;
    };
    const mLabel = (MEALS.find(m => m[0] === mealKey) || ['', ''])[1];
    const dLabel = (DAYS.find(d => d[0] === dayKey) || ['', ''])[1];
    openSheet({ title: dLabel + ' · ' + mLabel, render: render });
  }

  /* --- réglage d'un repas déjà planifié --- */

  function openMealEntry(dayKey, mealKey, idx) {
    const w = Store.week(currentWeek);
    const entry = (w[dayKey][mealKey] || [])[idx];
    if (!entry) return;
    if (entry.ing) { openFoodEntry(dayKey, mealKey, idx); return; }
    const rec = Store.recipe(entry.rid);

    const render = function () {
      const port = Number(entry.port) || 1;
      const per = rec ? Store.recipeMacros(rec).per : Store.zeroMacros();
      const m = Store.scaleMacros(per, port);
      return '<div class="card" style="padding:14px">' +
        '<div style="font-size:17px;font-weight:650;margin-bottom:8px">' + esc(rec ? rec.name : 'Recette supprimée') + '</div>' +
        '<div class="stepper">' +
          '<button data-act="port-minus" data-day="' + dayKey + '" data-meal="' + mealKey + '" data-i="' + idx + '">−</button>' +
          '<span class="val">' + port + '<small>portion' + (port > 1 ? 's' : '') + '</small></span>' +
          '<button data-act="port-plus" data-day="' + dayKey + '" data-meal="' + mealKey + '" data-i="' + idx + '">＋</button>' +
        '</div>' +
        '<div style="margin-top:12px">' + macroCards(m, 'pour ce repas') + '</div>' +
        '</div>' +
        (rec ? '<button class="btn block" data-act="recipe-open" data-id="' + rec.id + '">Voir la recette</button>' : '') +
        '<button class="btn block danger" style="margin-top:8px" data-act="meal-remove" ' +
          'data-day="' + dayKey + '" data-meal="' + mealKey + '" data-i="' + idx + '">Retirer du planning</button>';
    };
    openSheet({ title: 'Repas planifié', render: render });
  }

  /* --- quantité d'un aliment seul déjà planifié --- */

  function openFoodEntry(dayKey, mealKey, idx) {
    const entry = Store.week(currentWeek)[dayKey][mealKey][idx];
    const ing = Store.ingredient(entry.ing);
    const slot = ' data-day="' + dayKey + '" data-meal="' + mealKey + '" data-i="' + idx + '"';

    openSheet({
      title: 'Aliment planifié',
      render: function () {
        const opts = !ing ? '' : [{ label: '' }].concat(ing.measures || []).map(m =>
          '<option value="' + esc(m.label) + '"' + ((entry.measure || '') === m.label ? ' selected' : '') + '>' +
          esc(m.label || ing.unit) + '</option>').join('');
        return '<div class="card">' +
          (ing
            ? '<div class="ing-row"><span class="ing-name">' + esc(ing.name) + '</span>' +
              '<input class="qty" type="number" inputmode="decimal" step="any" min="0" value="' + esc(entry.qty) + '" ' +
                'aria-label="Quantité" data-act="food-qty"' + slot + '>' +
              '<select class="unit" aria-label="Unité" data-act="food-measure"' + slot + '>' + opts + '</select></div>'
            : '<div class="empty small">Aliment supprimé</div>') +
          '<div id="food-macros" style="padding:14px">' + macroCards(Store.entryMacros(entry), 'pour cet aliment') + '</div>' +
          '</div>' +
          '<button class="btn primary block" data-act="sheet-close">OK</button>' +
          '<button class="btn block danger" style="margin-top:8px" data-act="meal-remove"' + slot + '>Retirer du planning</button>';
      }
    });
  }

  function updateFoodEntry(t, patch) {
    const entry = Store.week(currentWeek)[t.dataset.day][t.dataset.meal][Number(t.dataset.i)];
    if (!entry || !entry.ing) return;
    Object.assign(entry, patch);
    Store.touchSlot(currentWeek, t.dataset.day, t.dataset.meal);
    Store.save();
    const box = document.getElementById('food-macros');
    if (box) box.innerHTML = macroCards(Store.entryMacros(entry), 'pour cet aliment');
  }

  /* --- objectifs quotidiens --- */

  function openGoals() {
    const goals = Store.state.settings.goals;
    openSheet({
      title: 'Objectifs quotidiens',
      render: function () {
        return '<div class="card">' + GOALS.map(([k, label, unit]) =>
            '<div class="field"><label for="goal-' + k + '">' + label + ' (' + unit + ')</label>' +
            '<input type="number" inputmode="numeric" min="0" step="1" id="goal-' + k + '" ' +
              'value="' + (goals[k] || '') + '" placeholder="Pas d\'objectif"></div>').join('') +
          '</div>' +
          '<div class="hint">Laisse vide ce que tu ne veux pas suivre. La progression s\'affiche dans la vue Jour.</div>' +
          '<button class="btn primary block" data-act="goals-save">Enregistrer</button>';
      }
    });
  }

  /* --- sélection d'un ingrédient (éditeur de recette) --- */

  let ingPickQuery = '';

  function openIngredientPicker(onPick) {
    ingPickQuery = '';
    const render = function () {
      const q = ingPickQuery.trim().toLowerCase();
      const list = Store.ingredients()
        .filter(i => !q || i.name.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
        .slice(0, 60);
      let h = '<div class="search-wrap"><input class="search" type="search" placeholder="Rechercher un ingrédient" ' +
        'value="' + esc(ingPickQuery) + '" data-act="ingpick-search" autocomplete="off"></div>';
      h += '<div class="card list">';
      h += '<button class="row" data-act="ingpick-create"><span class="grow"><span class="title" style="color:var(--accent)">＋ Créer un ingrédient' +
        (ingPickQuery.trim() ? ' « ' + esc(ingPickQuery.trim()) + ' »' : '') + '</span></span></button>';
      list.forEach(i => {
        h += '<button class="row" data-act="ingpick-take" data-id="' + i.id + '">' +
          '<span class="grow"><span class="title">' + esc(i.name) + '</span>' +
          '<span class="sub">' + Store.catLabel(i.cat) + ' · ' + n0(i.kcal) + ' kcal / 100 ' + i.unit + '</span></span>' +
          '<span class="chev">＋</span></button>';
      });
      h += '</div>';
      return h;
    };
    openSheet({ title: 'Ingrédients', render: render, onOpen: function (c) { c.onPick = onPick; } });
  }

  /* --- ajout d'un article libre à la liste de courses --- */

  function openExtraForm() {
    const draft = { label: '', cat: 'autre', catSet: false };
    const render = function () {
      return '<div class="card">' +
        '<div class="field"><label>Article</label><input type="text" value="' + esc(draft.label) + '" data-act="extraf-label" placeholder="Ex. Papier toilette" autocomplete="off"></div>' +
        '<div class="field"><label>Rayon</label><select data-act="extraf-cat">' +
          Store.CATEGORIES.map(c => '<option value="' + c[0] + '"' + (draft.cat === c[0] ? ' selected' : '') + '>' + c[1] + '</option>').join('') +
        '</select></div>' +
        '</div>' +
        '<div class="hint">Le rayon est deviné d\'après tes ingrédients ; tu peux le changer.</div>' +
        '<button class="btn primary block" data-act="extraf-save" style="margin-top:10px">Ajouter à la liste</button>';
    };
    const ctl = openSheet({
      title: 'Ajouter un article',
      render: render,
      onOpen: function (c) { c.draft = draft; }
    });
    const inp = ctl.body.querySelector('[data-act="extraf-label"]');
    if (inp) {
      inp.focus();
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); ctl.body.querySelector('[data-act="extraf-save"]').click(); }
      });
    }
  }

  /* --- formulaire d'ingrédient (création / édition) --- */

  function openIngredientForm(existing, onSaved) {
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { id: null, name: '', cat: 'autre', unit: 'g', kcal: 0, prot: 0, gluc: 0, lip: 0, measures: [] };

    const render = function () {
      let h = '<div class="card">' +
        '<div class="field"><label>Nom</label><input type="text" value="' + esc(draft.name) + '" data-act="ingf-name" placeholder="Ex. Tofu ferme"></div>' +
        '<div class="field"><label>Rayon</label><select data-act="ingf-cat">' +
          Store.CATEGORIES.map(c => '<option value="' + c[0] + '"' + (draft.cat === c[0] ? ' selected' : '') + '>' + c[1] + '</option>').join('') +
        '</select></div>' +
        '<div class="field"><label>Unité de base</label><select data-act="ingf-unit">' +
          '<option value="g"' + (draft.unit === 'g' ? ' selected' : '') + '>grammes (g)</option>' +
          '<option value="ml"' + (draft.unit === 'ml' ? ' selected' : '') + '>millilitres (ml)</option>' +
        '</select></div>' +
        '</div>';

      h += '<div class="section-title">Pour 100 ' + draft.unit + '</div><div class="card">' +
        '<div class="field field-row">' +
          '<div><label>Calories</label><input type="number" inputmode="decimal" step="any" value="' + draft.kcal + '" data-act="ingf-kcal"></div>' +
          '<div><label>Protéines (g)</label><input type="number" inputmode="decimal" step="any" value="' + draft.prot + '" data-act="ingf-prot"></div>' +
        '</div>' +
        '<div class="field field-row">' +
          '<div><label>Glucides (g)</label><input type="number" inputmode="decimal" step="any" value="' + draft.gluc + '" data-act="ingf-gluc"></div>' +
          '<div><label>Lipides (g)</label><input type="number" inputmode="decimal" step="any" value="' + draft.lip + '" data-act="ingf-lip"></div>' +
        '</div></div>';

      h += '<div class="section-title">Unités pratiques</div><div class="card">';
      draft.measures.forEach((m, i) => {
        h += '<div class="field field-row" style="align-items:flex-end">' +
          '<div><label>Libellé</label><input type="text" value="' + esc(m.label) + '" data-act="ingf-mlabel" data-i="' + i + '" placeholder="pièce"></div>' +
          '<div><label>= combien de ' + draft.unit + ' ?</label><input type="number" inputmode="decimal" step="any" value="' + m.g + '" data-act="ingf-mg" data-i="' + i + '"></div>' +
          '<div style="flex:0 0 34px"><button class="del" data-act="ingf-mdel" data-i="' + i + '">✕</button></div>' +
          '</div>';
      });
      h += '<button class="row" data-act="ingf-madd"><span class="grow"><span class="title" style="color:var(--accent)">＋ Ajouter une unité</span></span></button></div>';
      h += '<div class="hint">Exemple : « pièce » = 55 g pour un œuf, « c. à s. » = 10 g pour l\'huile. ' +
        'Tu pourras alors saisir « 2 pièces » dans une recette.</div>';

      h += '<button class="btn primary block" data-act="ingf-save" style="margin-top:10px">Enregistrer</button>';
      if (existing) {
        h += '<button class="btn block danger" data-act="ingf-delete" style="margin-top:8px">Supprimer l\'ingrédient</button>';
      }
      return h;
    };

    openSheet({
      title: existing ? 'Modifier l\'ingrédient' : 'Nouvel ingrédient',
      render: render,
      onOpen: function (c) { c.draft = draft; c.existing = existing; c.onSaved = onSaved; }
    });
  }

  /* --- configuration de la synchronisation --- */

  function openSyncSetup() {
    openSheet({
      title: 'Synchroniser deux téléphones',
      render: function () {
        return '<div class="hint" style="padding-bottom:14px">' +
            'Tes recettes et ton planning seront rangés dans un <b>gist secret</b> de ton compte GitHub, ' +
            'et les deux téléphones s\'y retrouveront automatiquement. Un gist secret ' +
            'n\'apparaît nulle part publiquement, mais toute personne qui a son lien peut le lire : ne le partage pas.' +
          '</div>' +
          '<div class="card"><div class="field">' +
            '<label>1. Crée un jeton d\'accès</label>' +
            '<a class="btn block" href="' + Sync.tokenUrl + '" target="_blank" rel="noopener">Ouvrir GitHub ↗</a>' +
            '<div class="hint" style="padding:8px 0 0">Sur la page GitHub : laisse la case <b>gist</b> cochée ' +
            '(c\'est la seule permission demandée), choisis une expiration, puis <b>Generate token</b>. ' +
            'Copie le jeton qui commence par <code>ghp_</code>.</div>' +
          '</div></div>' +
          '<div class="card"><div class="field">' +
            '<label>2. Colle le jeton ici</label>' +
            '<input type="password" id="sync-token" placeholder="ghp_…" autocomplete="off" ' +
              'autocapitalize="none" autocorrect="off" spellcheck="false">' +
          '</div></div>' +
          '<button class="btn primary block" data-act="sync-connect">Connecter cet appareil</button>' +
          '<div class="hint" style="padding-top:12px">Sur le deuxième téléphone, refais exactement la même ' +
            'manipulation avec le même jeton : l\'app retrouvera toute seule le gist existant et fusionnera ' +
            'les données des deux appareils.</div>';
      },
      onRender: function (body) {
        const inp = body.querySelector('#sync-token');
        if (inp) setTimeout(() => inp.focus(), 120);
      }
    });
  }

  function openSyncManage() {
    openSheet({
      title: 'Synchronisation',
      render: function () {
        return '<div class="card list">' +
            '<div class="row static"><span class="grow"><span class="title">Compte</span>' +
              '<span class="sub">' + esc(Sync.login || '—') + '</span></span></div>' +
            '<div class="row static"><span class="grow"><span class="title">Dernière synchro</span>' +
              '<span class="sub">' + esc(relTime(Sync.lastSyncAt)) + '</span></span></div>' +
            (Sync.lastError ? '<div class="row static"><span class="grow"><span class="title">Dernière erreur</span>' +
              '<span class="sub">' + esc(Sync.lastError) + '</span></span></div>' : '') +
          '</div>' +
          '<a class="btn block" href="' + Sync.gistUrl + '" target="_blank" rel="noopener">Voir le gist sur GitHub ↗</a>' +
          '<button class="btn block" data-act="sync-now" style="margin-top:8px">Synchroniser maintenant</button>' +
          '<button class="btn block danger" data-act="sync-disconnect" style="margin-top:8px">Déconnecter cet appareil</button>' +
          '<div class="hint" style="padding-top:12px">La déconnexion efface seulement le jeton stocké sur ce ' +
            'téléphone. Tes données locales et le gist restent intacts. Si tu perds un téléphone, révoque le ' +
            'jeton depuis github.com/settings/tokens.</div>';
      }
    });
  }

  /* ============================ actions ============================ */

  document.addEventListener('click', function (e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    const id = t.dataset.id;
    const i = t.dataset.i != null ? Number(t.dataset.i) : null;
    const dayKey = t.dataset.day, mealKey = t.dataset.meal;

    switch (act) {

      /* ---- navigation ---- */
      case 'back': history.back(); break;

      /* ---- bascule jour / semaine ---- */
      case 'mode-jour': {
        // en venant de la semaine : aujourd'hui si on y est, sinon son lundi
        const todayWeek = Store.weekKey(new Date());
        currentDate = (currentWeek === todayWeek) ? new Date() : Store.mondayFromKey(currentWeek);
        go('#/jour');
        break;
      }

      case 'mode-semaine':
        currentWeek = Store.weekKey(currentDate);
        go('#/semaine');
        break;

      case 'day-prev':
      case 'day-next': {
        const d = new Date(currentDate);
        d.setDate(d.getDate() + (act === 'day-next' ? 1 : -1));
        currentDate = d;
        currentWeek = Store.weekKey(d);
        render();
        break;
      }

      case 'day-today':
        currentDate = new Date();
        currentWeek = Store.weekKey(currentDate);
        render();
        break;

      case 'day-entry': go('#/recette/' + id); break;
      case 'goto-ingredients': ingQuery = ''; go('#/ingredients'); break;
      case 'sheet-close': dismissSheet(); break;

      /* ---- semaine ---- */
      case 'week-prev': currentWeek = Store.shiftWeek(currentWeek, -1); render(); break;
      case 'week-next': currentWeek = Store.shiftWeek(currentWeek, 1); render(); break;

      case 'week-menu':
        openSheet({
          title: esc(weekLabel(currentWeek)),
          render: function () {
            return '<button class="btn block" data-act="week-copy-prev">Copier la semaine précédente ici</button>' +
              '<button class="btn block" data-act="week-copy-next" style="margin-top:8px">Copier cette semaine vers la suivante</button>' +
              '<button class="btn block danger" data-act="clear-week" style="margin-top:8px">Vider cette semaine</button>';
          }
        });
        break;

      case 'week-copy-prev': {
        const src = Store.state.weeks[Store.shiftWeek(currentWeek, -1)];
        if (!src) { alert('La semaine précédente est vide.'); break; }
        if (Store.hasWeekContent(currentWeek) && !confirmAsk('Remplacer le contenu de cette semaine ?')) break;
        Store.state.weeks[currentWeek] = JSON.parse(JSON.stringify(src));
        Store.touchWeek(currentWeek);
        Store.save(); closeSheet(); render();
        break;
      }

      case 'week-copy-next': {
        const nk = Store.shiftWeek(currentWeek, 1);
        if (Store.hasWeekContent(nk) && !confirmAsk('La semaine suivante contient déjà des repas. La remplacer ?')) break;
        Store.state.weeks[nk] = JSON.parse(JSON.stringify(Store.week(currentWeek)));
        Store.touchWeek(nk);
        Store.save(); closeSheet();
        currentWeek = nk; go('#/semaine'); render();
        break;
      }

      case 'clear-week':
        if (!confirmAsk('Vider tous les repas de ' + weekLabel(currentWeek) + ' ?')) break;
        Store.state.weeks[currentWeek] = Store.emptyWeek();
        Store.state.shopping[currentWeek] = { checked: {}, extras: [] };
        Store.touchWeek(currentWeek); Store.touchShopping(currentWeek);
        Store.save(); closeSheet(); render();
        break;

      case 'meal-add': openRecipePicker(dayKey, mealKey); break;
      case 'meal-entry': openMealEntry(dayKey, mealKey, i); break;

      case 'pick-recipe': {
        const w = Store.week(currentWeek);
        w[dayKey][mealKey].push({ rid: id, port: 1 });
        Store.touchSlot(currentWeek, dayKey, mealKey);
        Store.save(); closeSheet(); render();
        break;
      }

      case 'picker-mode':
        pickerMode = id;
        pickerQuery = '';
        sheetCtl.refresh();
        break;

      case 'pick-food': {
        const ing = Store.ingredient(id);
        if (!ing) break;
        const m = (ing.measures || [])[0];
        const slot = Store.week(currentWeek)[dayKey][mealKey];
        slot.push({ ing: id, qty: m ? 1 : 100, measure: m ? m.label : '' });
        Store.touchSlot(currentWeek, dayKey, mealKey);
        Store.save();
        openFoodEntry(dayKey, mealKey, slot.length - 1);
        break;
      }

      case 'goals-edit': openGoals(); break;

      case 'goals-save':
        GOALS.forEach(([k]) => {
          Store.state.settings.goals[k] = Math.max(0, Math.round(Number(document.getElementById('goal-' + k).value) || 0));
        });
        Store.touchSettings();
        Store.save(); closeSheet(); render();
        break;

      case 'port-plus':
      case 'port-minus': {
        const w = Store.week(currentWeek);
        const entry = w[dayKey][mealKey][i];
        if (!entry) break;
        let p = (Number(entry.port) || 1) + (act === 'port-plus' ? 0.5 : -0.5);
        entry.port = Math.max(0.5, Math.round(p * 2) / 2);
        Store.touchSlot(currentWeek, dayKey, mealKey);
        Store.save();
        if (sheetCtl) sheetCtl.refresh();
        break;
      }

      case 'meal-remove': {
        const w = Store.week(currentWeek);
        w[dayKey][mealKey].splice(i, 1);
        Store.touchSlot(currentWeek, dayKey, mealKey);
        Store.save(); closeSheet(); render();
        break;
      }

      /* ---- recettes ---- */
      case 'recipe-new':
        Editor.draft = { id: Store.uid('rec'), name: '', portions: Store.state.settings.defaultPortions || 2, items: [], steps: [''] };
        Editor.isNew = true;
        go('#/recette-edit');
        break;

      case 'recipe-open': closeSheet(); go('#/recette/' + id); break;

      case 'recipe-edit': {
        const rec = Store.recipe(id);
        if (!rec) break;
        Editor.draft = JSON.parse(JSON.stringify(rec));
        if (!Editor.draft.steps || !Editor.draft.steps.length) Editor.draft.steps = [''];
        Editor.isNew = false;
        go('#/recette-edit');
        break;
      }

      case 'recipe-duplicate': {
        const rec = Store.recipe(id);
        if (!rec) break;
        const copy = JSON.parse(JSON.stringify(rec));
        copy.id = Store.uid('rec');
        copy.name = rec.name + ' (copie)';
        Store.touch(copy);
        Store.state.recipes.push(copy);
        Store.save();
        go('#/recette/' + copy.id);
        break;
      }

      case 'recipe-delete': {
        const rec = Store.recipe(id);
        if (!rec) break;
        if (!confirmAsk('Supprimer « ' + rec.name + ' » ? Elle sera aussi retirée des plannings.')) break;
        Store.deleteRecipe(id);
        Object.keys(Store.state.weeks).forEach(wkKey => {
          const w = Store.state.weeks[wkKey];
          let touched = false;
          DAYS.forEach(([dk]) => MEALS.forEach(([mk]) => {
            if (w[dk] && w[dk][mk] && w[dk][mk].some(en => en.rid === id)) {
              w[dk][mk] = w[dk][mk].filter(en => en.rid !== id);
              touched = true;
            }
          }));
          if (touched) Store.touchWeek(wkKey);
        });
        Store.save();
        go('#/recettes');
        break;
      }

      case 'recipe-plan': {
        const rec = Store.recipe(id);
        if (!rec) break;
        openSheet({
          title: 'Ajouter « ' + rec.name + ' »',
          render: function () {
            let h = '<div class="hint">Choisis un créneau de ' + esc(weekLabel(currentWeek)) + '</div><div class="card list">';
            DAYS.forEach(([dk, dl]) => {
              MEALS.forEach(([mk, ml]) => {
                h += '<button class="row" data-act="plan-slot" data-id="' + rec.id + '" data-day="' + dk + '" data-meal="' + mk + '">' +
                  '<span class="grow"><span class="title">' + dl + '</span><span class="sub">' + ml + '</span></span>' +
                  '<span class="chev">＋</span></button>';
              });
            });
            return h + '</div>';
          }
        });
        break;
      }

      case 'plan-slot': {
        const w = Store.week(currentWeek);
        w[dayKey][mealKey].push({ rid: id, port: 1 });
        Store.touchSlot(currentWeek, dayKey, mealKey);
        Store.save(); closeSheet();
        go('#/semaine');
        break;
      }

      /* ---- éditeur de recette ---- */
      case 'edit-cancel': {
        const target = (!Editor.isNew && Editor.draft && Store.recipe(Editor.draft.id))
          ? '#/recette/' + Editor.draft.id
          : '#/recettes';
        Editor.draft = null;
        Editor.isNew = false;
        go(target);
        break;
      }

      case 'edit-save': {
        const d = Editor.draft;
        if (!d) break;
        if (!d.name.trim()) { alert('Donne un nom à la recette.'); break; }
        d.portions = Math.max(1, Number(d.portions) || 1);
        d.steps = d.steps.filter(s => s.trim());
        Store.touch(d);
        const idx = Store.state.recipes.findIndex(r => r.id === d.id);
        if (idx >= 0) Store.state.recipes[idx] = d; else Store.state.recipes.push(d);
        Store.persist();
        Sync.schedule();
        const savedId = d.id;
        Editor.draft = null;
        Editor.isNew = false;
        go('#/recette/' + savedId);
        break;
      }

      case 'item-add':
        openIngredientPicker(function (ingId) {
          Editor.draft.items.push({ ing: ingId, qty: 100, measure: '' });
          const ing = Store.ingredient(ingId);
          if (ing && ing.measures && ing.measures.length) {
            Editor.draft.items[Editor.draft.items.length - 1].qty = 1;
            Editor.draft.items[Editor.draft.items.length - 1].measure = ing.measures[0].label;
          }
          closeSheet();
          render();
        });
        break;

      case 'item-del':
        Editor.draft.items.splice(i, 1);
        render();
        break;

      case 'step-add':
        Editor.draft.steps.push('');
        render();
        break;

      case 'step-del':
        Editor.draft.steps.splice(i, 1);
        if (!Editor.draft.steps.length) Editor.draft.steps = [''];
        render();
        break;

      /* ---- sélecteur d'ingrédient ---- */
      case 'ingpick-take': {
        const cb = sheetCtl && sheetCtl.onPick;
        if (cb) cb(id);
        break;
      }

      case 'ingpick-create': {
        const cb = sheetCtl && sheetCtl.onPick;
        const preset = ingPickQuery.trim();
        openIngredientForm(null, function (ing) {
          closeSheet();
          if (cb) cb(ing.id); else render();
        });
        if (preset && sheetCtl) {
          sheetCtl.draft.name = preset;
          sheetCtl.refresh();
        }
        break;
      }

      /* ---- formulaire d'ingrédient ---- */
      case 'ingf-madd':
        sheetCtl.draft.measures.push({ label: '', g: 0 });
        sheetCtl.refresh();
        break;

      case 'ingf-mdel':
        sheetCtl.draft.measures.splice(i, 1);
        sheetCtl.refresh();
        break;

      case 'ingf-save': {
        const d = sheetCtl.draft;
        if (!d.name.trim()) { alert('Donne un nom à l\'ingrédient.'); break; }
        d.measures = d.measures.filter(m => m.label.trim() && Number(m.g) > 0)
                               .map(m => ({ label: m.label.trim(), g: Number(m.g) }));
        ['kcal', 'prot', 'gluc', 'lip'].forEach(k => { d[k] = Number(d[k]) || 0; });
        d.name = d.name.trim();
        const cb = sheetCtl.onSaved;
        Store.touch(d);
        if (d.id) {
          const idx = Store.state.ingredients.findIndex(x => x.id === d.id);
          if (idx >= 0) Store.state.ingredients[idx] = d;
        } else {
          d.id = Store.uid('ing');
          Store.state.ingredients.push(d);
        }
        Store.persist();
        Sync.schedule();
        if (cb) cb(d); else { closeSheet(); render(); }
        break;
      }

      case 'ingf-delete': {
        const d = sheetCtl.draft;
        const used = Store.recipes().some(r => (r.items || []).some(it => it.ing === d.id));
        if (used) { alert('Cet ingrédient est utilisé dans une recette : retire-le d\'abord.'); break; }
        if (Store.ingredientPlanned(d.id)) { alert('Cet aliment figure dans ton planning : retire-le d\'abord.'); break; }
        if (!confirmAsk('Supprimer « ' + d.name + ' » ?')) break;
        Store.deleteIngredient(d.id);
        Store.persist(); Sync.schedule(); closeSheet(); render();
        break;
      }

      case 'ing-new': openIngredientForm(null, function () { closeSheet(); render(); }); break;
      case 'ing-edit': openIngredientForm(Store.ingredient(id), function () { closeSheet(); render(); }); break;

      /* ---- courses ---- */
      case 'extra-toggle': {
        const ex = Store.shoppingState(currentWeek).extras.find(x => x.id === id);
        if (!ex) break;
        ex.checked = !ex.checked;
        t.classList.toggle('done', ex.checked);
        t.setAttribute('aria-checked', String(ex.checked));
        clearTimeout(shopTimers[id]);
        delete shopTimers[id];
        if (ex.checked) scheduleExtraRemoval(currentWeek, id);
        Store.touchShopping(currentWeek);
        Store.save();
        document.getElementById('shop-count').textContent = shopCount(currentWeek);
        break;
      }

      case 'extra-add': openExtraForm(); break;

      case 'extraf-save': {
        const d = sheetCtl.draft;
        const label = d.label.trim();
        if (!label) { alert('Donne un nom à l\'article.'); break; }
        Store.shoppingState(currentWeek).extras.push({ id: Store.uid('ex'), label: label, cat: d.cat, checked: false });
        Store.touchShopping(currentWeek);
        Store.save();
        closeSheet(); render();
        break;
      }

      case 'shop-copy':
        copyText(shoppingAsText(), 'Liste copiée dans le presse-papier.');
        break;

      /* ---- réglages ---- */
      case 'export-file': {
        const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'nutri-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        break;
      }

      case 'export-copy':
        copyText(Store.exportJSON(), 'Sauvegarde copiée. Colle-la dans une note pour la conserver.');
        break;

      case 'import-file': {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'application/json,.json,text/plain';
        inp.addEventListener('change', function () {
          const f = inp.files && inp.files[0];
          if (!f) return;
          const fr = new FileReader();
          fr.onload = function () { doImport(String(fr.result)); };
          fr.readAsText(f);
        });
        inp.click();
        break;
      }

      case 'import-paste':
        openSheet({
          title: 'Restaurer depuis un texte',
          render: function () {
            return '<div class="card"><div class="field"><label>Colle ici le contenu de la sauvegarde</label>' +
              '<textarea id="import-area" rows="9" placeholder="{ ... }"></textarea></div></div>' +
              '<button class="btn primary block" data-act="import-run">Restaurer</button>';
          }
        });
        break;

      case 'import-run': {
        const area = document.getElementById('import-area');
        if (area) doImport(area.value);
        break;
      }

      /* ---- synchronisation ---- */
      case 'sync-setup': openSyncSetup(); break;
      case 'sync-manage': openSyncManage(); break;

      case 'sync-connect': {
        const inp = document.getElementById('sync-token');
        const token = inp ? inp.value.trim() : '';
        if (!token) { alert('Colle d\'abord le jeton GitHub.'); break; }
        t.disabled = true;
        t.textContent = 'Connexion…';
        Sync.connect(token).then(function () {
          closeSheet();
          toast('Synchronisation activée');
          render();
        }).catch(function (err) {
          t.disabled = false;
          t.textContent = 'Connecter cet appareil';
          alert('Connexion impossible.\n' + err.message);
        });
        break;
      }

      case 'sync-now':
        toast('Synchronisation…');
        Sync.sync(true).then(function (ok) {
          toast(ok ? 'Synchronisé' : 'Échec : ' + (Sync.lastError || 'inconnu'));
          closeSheet();
          render();
        });
        break;

      case 'sync-disconnect':
        if (!confirmAsk('Déconnecter cet appareil ? Les données locales sont conservées.')) break;
        Sync.disconnect();
        closeSheet();
        render();
        break;

      case 'factory-reset':
        if (!confirmAsk('Tout effacer et repartir de zéro ? Recettes et plannings seront perdus.')) break;
        if (!confirmAsk('Confirmation : cette action est définitive.')) break;
        if (Sync.enabled) Sync.disconnect();
        Store.reset();
        currentWeek = Store.weekKey(new Date());
        go('#/semaine'); render();
        break;
    }
  });

  function doImport(text) {
    try {
      Store.importJSON(text);
      currentWeek = Store.weekKey(new Date());
      closeSheet();
      alert('Sauvegarde restaurée.');
      go('#/semaine');
      render();
    } catch (err) {
      alert('Impossible de lire cette sauvegarde : ' + err.message);
    }
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => alert(okMsg),
        () => fallbackCopy(text, okMsg)
      );
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    try { document.execCommand('copy'); alert(okMsg); }
    catch (e) { alert('Copie impossible sur ce navigateur.'); }
    ta.remove();
  }

  /* ---- saisie clavier (sans re-rendu pour ne pas perdre le focus) ---- */

  document.addEventListener('input', function (e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    const i = t.dataset.i != null ? Number(t.dataset.i) : null;
    const v = t.value;

    switch (act) {
      case 'recipe-search': recipeQuery = v; renderListOnly(pageRecettes); break;
      case 'ing-search': ingQuery = v; renderListOnly(pageIngredients); break;
      case 'picker-search': pickerQuery = v; refreshSheetKeepFocus(); break;
      case 'ingpick-search': ingPickQuery = v; refreshSheetKeepFocus(); break;

      case 'draft-name': Editor.draft.name = v; break;
      case 'draft-portions': Editor.draft.portions = v; refreshDraftMacros(); break;
      case 'food-qty': updateFoodEntry(t, { qty: Math.max(0, Number(v) || 0) }); break;
      case 'item-qty': Editor.draft.items[i].qty = v; refreshDraftMacros(); break;
      case 'step-text': Editor.draft.steps[i] = v; break;

      case 'ingf-name': sheetCtl.draft.name = v; break;
      case 'extraf-label': {
        // Le rayon suit ce qui est tapé, tant qu'il n'a pas été choisi à la main
        const d = sheetCtl.draft;
        d.label = v;
        if (!d.catSet) {
          d.cat = Store.guessCategory(v);
          const sel = sheetCtl.body.querySelector('[data-act="extraf-cat"]');
          if (sel) sel.value = d.cat;
        }
        break;
      }
      case 'ingf-kcal': sheetCtl.draft.kcal = v; break;
      case 'ingf-prot': sheetCtl.draft.prot = v; break;
      case 'ingf-gluc': sheetCtl.draft.gluc = v; break;
      case 'ingf-lip': sheetCtl.draft.lip = v; break;
      case 'ingf-mlabel': sheetCtl.draft.measures[i].label = v; break;
      case 'ingf-mg': sheetCtl.draft.measures[i].g = v; break;
    }
  });

  document.addEventListener('change', function (e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const i = t.dataset.i != null ? Number(t.dataset.i) : null;
    switch (t.dataset.act) {
      case 'food-measure': updateFoodEntry(t, { measure: t.value }); break;
      case 'item-measure': Editor.draft.items[i].measure = t.value; refreshDraftMacros(); break;
      case 'ingf-cat': sheetCtl.draft.cat = t.value; break;
      case 'extraf-cat': sheetCtl.draft.cat = t.value; sheetCtl.draft.catSet = true; break;
      case 'ingf-unit': sheetCtl.draft.unit = t.value; sheetCtl.refresh(); break;
    }
  });

  // Re-rendu de la liste en conservant le curseur dans le champ de recherche
  function renderListOnly(pageFn) {
    const active = document.activeElement;
    const pos = active && active.selectionStart;
    view.innerHTML = pageFn();
    const inp = view.querySelector('.search');
    if (inp) {
      inp.focus();
      try { inp.setSelectionRange(pos, pos); } catch (e) {}
    }
  }

  function refreshSheetKeepFocus() {
    if (!sheetCtl) return;
    const pos = document.activeElement && document.activeElement.selectionStart;
    sheetCtl.refresh();
    const inp = sheetCtl.body.querySelector('.search');
    if (inp) {
      inp.focus();
      try { inp.setSelectionRange(pos, pos); } catch (e) {}
    }
  }

  /* ---- petit bandeau d'information passager ---- */

  let toastTimer = null;

  function toast(msg) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  /* Une nouvelle version est installée : on recharge pour l'afficher, mais jamais
     pendant une saisie (ce sera fait au changement de page suivant). */
  let updateReady = false;

  function applyUpdate() {
    if (!updateReady || sheetCtl || route().name === 'recette-edit') return;
    updateReady = false;
    Store.persist();
    location.reload();
  }

  /* ============================ démarrage ============================ */

  window.addEventListener('hashchange', function () { closeSheet(); render(); applyUpdate(); });

  Store.load();
  // l'app s'ouvre toujours sur la journée en cours
  if (!location.hash || location.hash === '#/' || location.hash === '#/semaine') {
    location.hash = '#/jour';
  }
  currentDate = new Date();
  currentWeek = Store.weekKey(currentDate);
  render();

  /* La synchro peut ramener des données pendant qu'une page est affichée :
     on rafraîchit, sauf si une saisie est en cours pour ne pas la perdre. */
  Sync.onPulled = function () {
    const editing = route().name === 'recette-edit' || sheetCtl;
    if (!editing) render();
    toast('Données mises à jour depuis l\'autre appareil');
  };

  Sync.onStatus = function (status, msg) {
    if (status === 'error' && msg) toast('Synchro : ' + msg);
    const line = document.getElementById('sync-line');
    if (line && status === 'syncing') line.textContent = 'Synchronisation en cours…';
    if (line && status === 'ok') line.textContent = 'Dernière synchro à l\'instant';
  };

  Sync.init();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const sw = navigator.serviceWorker;
    const updating = !!sw.controller;   // faux à la toute première visite : rien à recharger
    sw.addEventListener('controllerchange', function () {
      if (updating) { updateReady = true; applyUpdate(); }
    });
    sw.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      // sur iPhone l'app est souvent reprise sans être rechargée : on vérifie à chaque retour
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') reg.update().catch(function () {});
      });
    }).catch(function () { /* hors-ligne non critique */ });
  }

  // Demande au navigateur de ne pas purger le stockage local
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(function () {});
  }
})();
