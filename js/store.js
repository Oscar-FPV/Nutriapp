/* Nutri — état de l'application et persistance locale.
   Toutes les données vivent dans le localStorage de l'iPhone, sous une seule clé.
   Aucune donnée ne sort du téléphone (hors export volontaire). */

const Store = (function () {
  const KEY = 'nutri.data.v1';
  const SCHEMA = 1;

  const DAYS = [
    ['lun', 'Lundi'], ['mar', 'Mardi'], ['mer', 'Mercredi'], ['jeu', 'Jeudi'],
    ['ven', 'Vendredi'], ['sam', 'Samedi'], ['dim', 'Dimanche']
  ];
  const MEALS = [
    ['pdj', 'Petit-déjeuner'], ['midi', 'Déjeuner'], ['soir', 'Dîner']
  ];

  let state = null;
  let saveTimer = null;

  /* ---------------- identifiants & utilitaires ---------------- */

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function round(n, d) {
    const f = Math.pow(10, d || 0);
    return Math.round(n * f) / f;
  }

  /* ---------------- semaines ISO ---------------- */

  // Lundi de la semaine contenant `date`
  function mondayOf(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const shift = (d.getDay() + 6) % 7; // 0 = lundi
    d.setDate(d.getDate() - shift);
    return d;
  }

  // Clé stable et triable : "2026-W34"
  function weekKey(date) {
    const d = mondayOf(date);
    const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3);
    const jan1 = new Date(thursday.getFullYear(), 0, 1);
    const week = Math.ceil((((thursday - jan1) / 86400000) + 1) / 7);
    return thursday.getFullYear() + '-W' + String(week).padStart(2, '0');
  }

  function shiftWeek(key, delta) {
    const d = mondayFromKey(key);
    d.setDate(d.getDate() + delta * 7);
    return weekKey(d);
  }

  function mondayFromKey(key) {
    const [y, w] = key.split('-W').map(Number);
    // 4 janvier appartient toujours à la semaine 1 (norme ISO)
    const jan4 = new Date(y, 0, 4);
    const monday1 = mondayOf(jan4);
    monday1.setDate(monday1.getDate() + (w - 1) * 7);
    return monday1;
  }

  function dateOfDay(weekK, dayKey) {
    const idx = DAYS.findIndex(d => d[0] === dayKey);
    const d = mondayFromKey(weekK);
    d.setDate(d.getDate() + idx);
    return d;
  }

  function todayKeys() {
    const now = new Date();
    return { week: weekKey(now), day: DAYS[(now.getDay() + 6) % 7][0] };
  }

  /* ---------------- structure par défaut ---------------- */

  function emptyWeek() {
    const w = {};
    DAYS.forEach(([dk]) => {
      w[dk] = {};
      MEALS.forEach(([mk]) => { w[dk][mk] = []; });
    });
    return w;
  }

  function seedState() {
    return {
      schema: SCHEMA,
      createdAt: new Date().toISOString(),
      ingredients: SEED_INGREDIENTS.map(row => ({
        id: uid('ing'),
        name: row[0],
        cat: row[1],
        unit: row[2],
        kcal: row[3], prot: row[4], gluc: row[5], lip: row[6],
        measures: (row[7] || []).map(m => ({ label: m[0], g: m[1] }))
      })),
      recipes: [],
      weeks: {},
      shopping: {},
      settings: { defaultPortions: 2 }
    };
  }

  /* ---------------- chargement / sauvegarde ---------------- */

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        state = migrate(JSON.parse(raw));
        return state;
      }
    } catch (e) {
      console.warn('Données illisibles, réinitialisation', e);
    }
    state = seedState();
    persist();
    return state;
  }

  function migrate(data) {
    if (!data || typeof data !== 'object') return seedState();
    data.schema = data.schema || SCHEMA;
    data.ingredients = data.ingredients || [];
    data.recipes = data.recipes || [];
    data.weeks = data.weeks || {};
    data.shopping = data.shopping || {};
    data.settings = Object.assign({ defaultPortions: 2 }, data.settings || {});
    return data;
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      alert('Impossible d\'enregistrer : le stockage du navigateur est plein ou bloqué.\n' +
            'Pense à exporter une sauvegarde depuis Réglages.');
    }
  }

  // Écriture différée : évite d'écrire à chaque frappe clavier
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 150);
  }

  /* ---------------- accès aux données ---------------- */

  function ingredient(id) { return state.ingredients.find(i => i.id === id) || null; }
  function recipe(id) { return state.recipes.find(r => r.id === id) || null; }

  function week(key) {
    if (!state.weeks[key]) state.weeks[key] = emptyWeek();
    const w = state.weeks[key];
    // sécurité si le modèle a évolué
    DAYS.forEach(([dk]) => {
      if (!w[dk]) w[dk] = {};
      MEALS.forEach(([mk]) => { if (!Array.isArray(w[dk][mk])) w[dk][mk] = []; });
    });
    return w;
  }

  function hasWeekContent(key) {
    const w = state.weeks[key];
    if (!w) return false;
    return DAYS.some(([dk]) => MEALS.some(([mk]) => (w[dk] && w[dk][mk] || []).length));
  }

  function shoppingState(key) {
    if (!state.shopping[key]) state.shopping[key] = { checked: {}, extras: [] };
    const s = state.shopping[key];
    s.checked = s.checked || {};
    s.extras = s.extras || [];
    return s;
  }

  /* ---------------- calculs ---------------- */

  // Quantité d'une ligne de recette convertie en unité de base (g ou ml)
  function lineBase(item) {
    const ing = ingredient(item.ing);
    if (!ing) return 0;
    if (!item.measure) return Number(item.qty) || 0;
    const m = (ing.measures || []).find(x => x.label === item.measure);
    return m ? (Number(item.qty) || 0) * m.g : (Number(item.qty) || 0);
  }

  function lineMacros(item) {
    const ing = ingredient(item.ing);
    if (!ing) return { kcal: 0, prot: 0, gluc: 0, lip: 0 };
    const q = lineBase(item) / 100;
    return {
      kcal: (ing.kcal || 0) * q,
      prot: (ing.prot || 0) * q,
      gluc: (ing.gluc || 0) * q,
      lip: (ing.lip || 0) * q
    };
  }

  function addMacros(a, b) {
    return { kcal: a.kcal + b.kcal, prot: a.prot + b.prot, gluc: a.gluc + b.gluc, lip: a.lip + b.lip };
  }

  function zeroMacros() { return { kcal: 0, prot: 0, gluc: 0, lip: 0 }; }

  function scaleMacros(m, f) {
    return { kcal: m.kcal * f, prot: m.prot * f, gluc: m.gluc * f, lip: m.lip * f };
  }

  // Macros de la recette entière puis d'une portion
  function recipeMacros(rec) {
    const total = (rec.items || []).reduce((acc, it) => addMacros(acc, lineMacros(it)), zeroMacros());
    const portions = Math.max(1, Number(rec.portions) || 1);
    return { total: total, per: scaleMacros(total, 1 / portions) };
  }

  function mealMacros(entries) {
    return (entries || []).reduce((acc, e) => {
      const rec = recipe(e.rid);
      if (!rec) return acc;
      const per = recipeMacros(rec).per;
      return addMacros(acc, scaleMacros(per, Number(e.port) || 1));
    }, zeroMacros());
  }

  function dayMacros(weekK, dayKey) {
    const w = week(weekK);
    return MEALS.reduce((acc, [mk]) => addMacros(acc, mealMacros(w[dayKey][mk])), zeroMacros());
  }

  /* ---------------- liste de courses ---------------- */

  /* Agrège tous les ingrédients de la semaine en unité de base,
     en gardant la mesure pratique la plus utilisée pour l'affichage. */
  function shoppingList(weekK) {
    const w = week(weekK);
    const acc = {}; // ingId -> { base, measures: {label: count} }

    DAYS.forEach(([dk]) => MEALS.forEach(([mk]) => {
      (w[dk][mk] || []).forEach(entry => {
        const rec = recipe(entry.rid);
        if (!rec) return;
        const factor = (Number(entry.port) || 1) / Math.max(1, Number(rec.portions) || 1);
        (rec.items || []).forEach(item => {
          const ing = ingredient(item.ing);
          if (!ing) return;
          if (!acc[ing.id]) acc[ing.id] = { ing: ing, base: 0, measures: {} };
          acc[ing.id].base += lineBase(item) * factor;
          if (item.measure) {
            acc[ing.id].measures[item.measure] = (acc[ing.id].measures[item.measure] || 0) + 1;
          }
        });
      });
    }));

    const rows = Object.keys(acc).map(id => {
      const a = acc[id];
      let best = null, bestCount = 0;
      Object.keys(a.measures).forEach(label => {
        if (a.measures[label] > bestCount) { best = label; bestCount = a.measures[label]; }
      });
      return { ing: a.ing, base: a.base, measure: best };
    });

    // Regroupement par rayon, dans l'ordre défini par SEED_CATEGORIES
    const order = SEED_CATEGORIES.map(c => c[0]);
    const groups = [];
    order.forEach(catKey => {
      const items = rows.filter(r => (r.ing.cat || 'autre') === catKey)
                        .sort((a, b) => a.ing.name.localeCompare(b.ing.name, 'fr'));
      if (items.length) {
        groups.push({ cat: catKey, label: catLabel(catKey), items: items });
      }
    });
    return groups;
  }

  function catLabel(key) {
    const c = SEED_CATEGORIES.find(x => x[0] === key);
    return c ? c[1] : 'Autre';
  }

  /* ---------------- export / import ---------------- */

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.ingredients) || !Array.isArray(data.recipes)) {
      throw new Error('Fichier non reconnu');
    }
    state = migrate(data);
    persist();
    return state;
  }

  function reset() {
    state = seedState();
    persist();
    return state;
  }

  return {
    DAYS, MEALS, CATEGORIES: SEED_CATEGORIES,
    get state() { return state; },
    load, save, persist, uid, round,
    weekKey, shiftWeek, mondayFromKey, dateOfDay, todayKeys,
    ingredient, recipe, week, hasWeekContent, shoppingState, emptyWeek,
    lineBase, lineMacros, recipeMacros, mealMacros, dayMacros,
    addMacros, zeroMacros, scaleMacros,
    shoppingList, catLabel,
    exportJSON, importJSON, reset
  };
})();
