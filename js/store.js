/* Nutri — état de l'application, persistance locale et fusion multi-appareils.
   Les données vivent dans le localStorage. Chaque entité porte un horodatage
   (`up`) qui permet de fusionner proprement deux téléphones : le plus récent
   gagne, entité par entité. Les suppressions laissent une pierre tombale
   (`del: true`) pour ne pas « ressusciter » lors d'une synchro. */

const Store = (function () {
  const KEY = 'nutri.data.v1';
  const SCHEMA = 2;
  const TOMBSTONE_TTL = 90 * 24 * 3600 * 1000; // 90 jours

  const DAYS = [
    ['lun', 'Lundi'], ['mar', 'Mardi'], ['mer', 'Mercredi'], ['jeu', 'Jeudi'],
    ['ven', 'Vendredi'], ['sam', 'Samedi'], ['dim', 'Dimanche']
  ];
  const MEALS = [
    ['pdj', 'Petit-déjeuner'], ['midi', 'Déjeuner'], ['coll', 'Collation'], ['soir', 'Dîner']
  ];

  let state = null;
  let saveTimer = null;

  const api = {};           // exporté en bas
  api.onChange = null;      // appelé après chaque modification locale (utilisé par Sync)

  /* ---------------- identifiants & utilitaires ---------------- */

  function now() { return Date.now(); }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  /* Identifiant stable dérivé du nom : les deux téléphones génèrent le même
     id pour un ingrédient de la base pré-remplie, donc pas de doublons. */
  function seedId(name) {
    const slug = String(name)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    return 'ing_s_' + slug;
  }

  function round(n, d) {
    const f = Math.pow(10, d || 0);
    return Math.round(n * f) / f;
  }

  /* ---------------- semaines ISO ---------------- */

  function mondayOf(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const shift = (d.getDay() + 6) % 7; // 0 = lundi
    d.setDate(d.getDate() - shift);
    return d;
  }

  function weekKey(date) {
    const d = mondayOf(date);
    const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3);
    const jan1 = new Date(thursday.getFullYear(), 0, 1);
    const week = Math.ceil((((thursday - jan1) / 86400000) + 1) / 7);
    return thursday.getFullYear() + '-W' + String(week).padStart(2, '0');
  }

  function mondayFromKey(key) {
    const [y, w] = key.split('-W').map(Number);
    const monday1 = mondayOf(new Date(y, 0, 4)); // le 4 janvier est toujours en semaine 1
    monday1.setDate(monday1.getDate() + (w - 1) * 7);
    return monday1;
  }

  function shiftWeek(key, delta) {
    const d = mondayFromKey(key);
    d.setDate(d.getDate() + delta * 7);
    return weekKey(d);
  }

  function dateOfDay(weekK, dayKey) {
    const idx = DAYS.findIndex(d => d[0] === dayKey);
    const d = mondayFromKey(weekK);
    d.setDate(d.getDate() + idx);
    return d;
  }

  function todayKeys() {
    const d = new Date();
    return { week: weekKey(d), day: DAYS[(d.getDay() + 6) % 7][0] };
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

  function seedIngredients() { return SEED_INGREDIENTS.map(seedIngredient); }

  function seedIngredient(row) {
    return {
      id: seedId(row[0]),
      name: row[0],
      cat: row[1],
      unit: row[2],
      kcal: row[3], prot: row[4], gluc: row[5], lip: row[6],
      measures: (row[7] || []).map(m => ({ label: m[0], g: m[1] })),
      up: 0 // jamais modifié : n'écrase rien lors d'une fusion
    };
  }

  function defaultGoals() { return { kcal: 0, prot: 0, gluc: 0, lip: 0 }; } // 0 = pas d'objectif

  function seedState() {
    return applyLibrary({
      schema: SCHEMA,
      createdAt: new Date().toISOString(),
      ingredients: seedIngredients(),
      recipes: [],
      weeks: {},
      shopping: {},
      settings: { defaultPortions: 2, goals: defaultGoals() },
      meta: { weeks: {}, slots: {}, shopping: {}, settings: 0, library: 0 }
    });
  }

  /* ---------------- chargement / migration ---------------- */

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (raw) {
        state = migrate(JSON.parse(raw));
        persist();
        return state;
      }
    } catch (e) {
      console.warn('Données illisibles, réinitialisation', e);
      // on garde une copie de côté plutôt que de perdre recettes et plannings
      try { localStorage.setItem(KEY + '.secours', raw); } catch (e2) { /* stockage plein */ }
    }
    state = seedState();
    persist();
    return state;
  }

  function migrate(data) {
    if (!data || typeof data !== 'object') return seedState();
    data.ingredients = data.ingredients || [];
    data.recipes = data.recipes || [];
    data.weeks = data.weeks || {};
    data.shopping = data.shopping || {};
    data.settings = Object.assign({ defaultPortions: 2 }, data.settings || {});
    data.settings.goals = Object.assign(defaultGoals(), data.settings.goals || {});
    data.meta = data.meta || {};
    data.meta.weeks = data.meta.weeks || {};
    data.meta.slots = data.meta.slots || {};
    data.meta.shopping = data.meta.shopping || {};
    data.meta.settings = data.meta.settings || 0;

    if ((data.schema || 1) < 2) alignSeedIds(data);
    data.schema = SCHEMA;

    purgeTombstones(data);
    return applyLibrary(data);
  }

  /* ---------------- bibliothèque de recettes ---------------- */

  const SMALL_WORDS = ['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'et', 'en'];

  /* Clé de comparaison de deux noms de recettes : « Fêta saumon four » et
     « Saumon feta au four » donnent la même. */
  function recipeKey(name) {
    return fold(name).replace(/\bpdt\b/g, 'pomme terre').split(' ')
      .filter(w => w && SMALL_WORDS.indexOf(w) < 0)
      .map(w => w.replace(/(s|x)$/, ''))
      .sort().join(' ');
  }

  function isBlankRecipe(rec) {
    return !(rec.items || []).length && !(rec.steps || []).some(s => String(s || '').trim());
  }

  /* Ajoute les recettes fournies et remplit celles du même nom restées vides.
     Rejoué à chaque chargement et après chaque synchro, donc sans effet s'il n'y
     a rien à faire, et au résultat identique sur tous les appareils : les
     horodatages sont dérivés (+1) et non pris à l'horloge, pour qu'une vraie
     modification de l'utilisateur l'emporte toujours. */
  function applyLibrary(data) {
    const adding = (data.meta.library || 0) < LIBRARY_VERSION;

    LIBRARY_RECIPES.forEach(lib => {
      const seedRid = 'rec_s_' + seedId(lib.name).slice(6);
      const keys = [lib.name].concat(lib.alias || []).map(recipeKey);
      const own = data.recipes
        .filter(r => !r.del && r.id !== seedRid && keys.indexOf(recipeKey(r.name)) >= 0)
        .sort((a, b) => (isBlankRecipe(a) - isBlankRecipe(b)) || (a.id < b.id ? -1 : 1));
      const seeded = data.recipes.find(r => r.id === seedRid);

      if (!own.length) {
        if (adding && !seeded) {
          data.recipes.push({
            id: seedRid, name: lib.name, portions: lib.portions,
            items: libraryItems(data, lib), steps: lib.steps.slice(), up: 0
          });
        }
        return;
      }

      // Même recette créée deux fois : la copie vide s'efface devant l'autre.
      const kept = [];
      own.forEach(r => {
        const twin = isBlankRecipe(r) && kept.find(k => recipeKey(k.name) === recipeKey(r.name));
        if (twin) {
          replaceRecipe(data, r.id, twin.id);
          data.recipes[data.recipes.indexOf(r)] = { id: r.id, del: true, up: (r.up || 0) + 1 };
        } else {
          kept.push(r);
        }
      });

      kept.filter(isBlankRecipe).forEach(r => {
        r.portions = lib.portions;
        r.items = libraryItems(data, lib);
        r.steps = lib.steps.slice();
        r.up = (r.up || 0) + 1;
      });

      // Un autre appareil a pu ajouter la recette fournie avant la synchro : celle
      // de l'utilisateur prime, sauf s'il a aussi modifié la recette fournie.
      if (!seeded || (!seeded.del && !(seeded.up > 0))) {
        if (seeded) data.recipes.splice(data.recipes.indexOf(seeded), 1);
        replaceRecipe(data, seedRid, kept[0].id);
      }
    });

    data.meta.library = Math.max(data.meta.library || 0, LIBRARY_VERSION);
    return data;
  }

  function replaceRecipe(data, fromId, toId) {
    Object.keys(data.weeks).forEach(wk => DAYS.forEach(([dk]) => MEALS.forEach(([mk]) => {
      const day = data.weeks[wk][dk];
      ((day && day[mk]) || []).forEach(e => { if (e.rid === fromId) e.rid = toId; });
    })));
  }

  function libraryItems(data, lib) {
    return lib.items.map(([name, qty, measure]) => {
      const row = SEED_INGREDIENTS.find(r => r[0] === name);
      const id = seedId(name);
      let ing = data.ingredients.find(i => i.id === id);
      if (!ing || ing.del) {
        // un ingrédient du même nom créé à la main évite un doublon dans les courses
        const mine = data.ingredients.find(i => !i.del && fold(i.name) === fold(name) && i.unit === row[2]);
        if (mine) {
          ing = mine;
        } else {
          const fresh = seedIngredient(row);
          if (ing) { fresh.up = (ing.up || 0) + 1; data.ingredients[data.ingredients.indexOf(ing)] = fresh; }
          else data.ingredients.push(fresh);
          ing = fresh;
        }
      }
      if (!measure || (ing.measures || []).some(m => m.label === measure)) {
        return { ing: ing.id, qty: qty, measure: measure || '' };
      }
      // mesure absente de l'ingrédient de l'utilisateur : on passe en g/ml
      return { ing: ing.id, qty: round(qty * row[7].find(m => m[0] === measure)[1], 1), measure: '' };
    });
  }

  /* Schéma 1 → 2 : les ingrédients de la base pré-remplie avaient un id
     aléatoire, différent d'un téléphone à l'autre. On les réaligne sur un id
     dérivé du nom et on répercute le changement dans les recettes. */
  function alignSeedIds(data) {
    const byName = {};
    SEED_INGREDIENTS.forEach(row => { byName[row[0].toLowerCase()] = seedId(row[0]); });

    const remap = {};
    data.ingredients.forEach(ing => {
      const target = byName[String(ing.name || '').toLowerCase()];
      if (target && ing.id !== target && !(ing.up > 0)) {
        remap[ing.id] = target;
        ing.id = target;
      }
      if (ing.up == null) ing.up = 0;
    });

    // doublons éventuels après réalignement
    const seen = {};
    data.ingredients = data.ingredients.filter(ing => {
      if (seen[ing.id]) return false;
      seen[ing.id] = true;
      return true;
    });

    data.recipes.forEach(rec => {
      if (rec.up == null) rec.up = now();
      (rec.items || []).forEach(it => { if (remap[it.ing]) it.ing = remap[it.ing]; });
    });

    Object.keys(data.shopping).forEach(wk => {
      const checked = data.shopping[wk].checked || {};
      Object.keys(checked).forEach(id => {
        if (remap[id]) { checked[remap[id]] = checked[id]; delete checked[id]; }
      });
    });

    // les semaines existantes reçoivent un horodatage pour participer à la fusion
    Object.keys(data.weeks).forEach(k => { if (!data.meta.weeks[k]) data.meta.weeks[k] = now(); });
    Object.keys(data.shopping).forEach(k => { if (!data.meta.shopping[k]) data.meta.shopping[k] = now(); });
  }

  function purgeTombstones(data) {
    const limit = now() - TOMBSTONE_TTL;
    const alive = x => !(x.del && (x.up || 0) < limit);
    data.ingredients = data.ingredients.filter(alive);
    data.recipes = data.recipes.filter(alive);
  }

  /* ---------------- sauvegarde ---------------- */

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      alert('Impossible d\'enregistrer : le stockage du navigateur est plein ou bloqué.\n' +
            'Pense à exporter une sauvegarde depuis Réglages.');
    }
  }

  // Écriture différée (évite d'écrire à chaque frappe) + signal à la synchro
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      persist();
      if (api.onChange) api.onChange();
    }, 150);
  }

  // Sauvegarde immédiate, utilisée par la synchro pour éviter une boucle
  function persistSilently() { persist(); }

  /* ---------------- accès aux données ---------------- */

  function live(arr) { return arr.filter(x => !x.del); }

  function ingredients() { return live(state.ingredients); }
  function recipes() { return live(state.recipes); }

  function ingredient(id) {
    const i = state.ingredients.find(x => x.id === id);
    return (i && !i.del) ? i : null;
  }

  function recipe(id) {
    const r = state.recipes.find(x => x.id === id);
    return (r && !r.del) ? r : null;
  }

  function deleteRecipe(id) {
    const idx = state.recipes.findIndex(r => r.id === id);
    if (idx >= 0) state.recipes[idx] = { id: id, del: true, up: now() };
  }

  function deleteIngredient(id) {
    const idx = state.ingredients.findIndex(i => i.id === id);
    if (idx >= 0) state.ingredients[idx] = { id: id, del: true, up: now() };
  }

  function week(key) {
    if (!state.weeks[key]) state.weeks[key] = emptyWeek();
    const w = state.weeks[key];
    DAYS.forEach(([dk]) => {
      if (!w[dk]) w[dk] = {};
      MEALS.forEach(([mk]) => { if (!Array.isArray(w[dk][mk])) w[dk][mk] = []; });
    });
    return w;
  }

  function hasWeekContent(key) {
    const w = state.weeks[key];
    if (!w) return false;
    return DAYS.some(([dk]) => MEALS.some(([mk]) => ((w[dk] && w[dk][mk]) || []).length));
  }

  function shoppingState(key) {
    if (!state.shopping[key]) state.shopping[key] = { checked: {}, extras: [] };
    const s = state.shopping[key];
    s.checked = s.checked || {};
    s.extras = s.extras || [];
    return s;
  }

  /* Horodatage : à appeler juste avant Store.save() sur la zone modifiée.
     Les créneaux sont datés un par un (`meta.slots`) pour que deux téléphones
     puissent remplir des jours différents de la même semaine sans s'écraser. */
  function slotMeta(key) {
    if (!state.meta.slots) state.meta.slots = {};
    if (!state.meta.slots[key]) state.meta.slots[key] = {};
    return state.meta.slots[key];
  }

  function touchSlot(key, dayKey, mealKey) {
    slotMeta(key)[dayKey + '.' + mealKey] = now();
    state.meta.weeks[key] = now();
  }

  function touchWeek(key) {
    const t = now();
    const slots = slotMeta(key);
    DAYS.forEach(([dk]) => MEALS.forEach(([mk]) => { slots[dk + '.' + mk] = t; }));
    state.meta.weeks[key] = t;
  }

  function touchShopping(key) { state.meta.shopping[key] = now(); }
  function touchSettings() { state.meta.settings = now(); }
  function touch(entity) { entity.up = now(); return entity; }

  /* ---------------- calculs ---------------- */

  function lineBase(item) {
    const ing = ingredient(item.ing);
    if (!ing) return 0;
    if (!item.measure) return Number(item.qty) || 0;
    const m = (ing.measures || []).find(x => x.label === item.measure);
    return m ? (Number(item.qty) || 0) * m.g : (Number(item.qty) || 0);
  }

  function lineMacros(item) {
    const ing = ingredient(item.ing);
    if (!ing) return zeroMacros();
    const q = lineBase(item) / 100;
    return {
      kcal: (ing.kcal || 0) * q,
      prot: (ing.prot || 0) * q,
      gluc: (ing.gluc || 0) * q,
      lip: (ing.lip || 0) * q
    };
  }

  function zeroMacros() { return { kcal: 0, prot: 0, gluc: 0, lip: 0 }; }

  function addMacros(a, b) {
    return { kcal: a.kcal + b.kcal, prot: a.prot + b.prot, gluc: a.gluc + b.gluc, lip: a.lip + b.lip };
  }

  function scaleMacros(m, f) {
    return { kcal: m.kcal * f, prot: m.prot * f, gluc: m.gluc * f, lip: m.lip * f };
  }

  function recipeMacros(rec) {
    const total = (rec.items || []).reduce((acc, it) => addMacros(acc, lineMacros(it)), zeroMacros());
    const portions = Math.max(1, Number(rec.portions) || 1);
    return { total: total, per: scaleMacros(total, 1 / portions) };
  }

  /* Une entrée du planning est soit une recette { rid, port },
     soit un aliment seul { ing, qty, measure }. */
  function entryMacros(e) {
    if (e.ing) return lineMacros(e);
    const rec = recipe(e.rid);
    return rec ? scaleMacros(recipeMacros(rec).per, Number(e.port) || 1) : zeroMacros();
  }

  function mealMacros(entries) {
    return (entries || []).reduce((acc, e) => addMacros(acc, entryMacros(e)), zeroMacros());
  }

  function ingredientPlanned(id) {
    return Object.keys(state.weeks).some(wk => DAYS.some(([dk]) => MEALS.some(([mk]) => {
      const day = state.weeks[wk][dk];
      return ((day && day[mk]) || []).some(e => e.ing === id);
    })));
  }

  function dayMacros(weekK, dayKey) {
    const w = week(weekK);
    return MEALS.reduce((acc, [mk]) => addMacros(acc, mealMacros(w[dayKey][mk])), zeroMacros());
  }

  /* ---------------- liste de courses ---------------- */

  /* Articles ajoutés à la main, regroupés par rayon. */
  function shoppingList(weekK) {
    const extras = shoppingState(weekK).extras;
    return SEED_CATEGORIES.map(([catKey, label]) => ({
      cat: catKey,
      label: label,
      extras: extras.filter(e => extraCat(e) === catKey)
                    .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
    })).filter(g => g.extras.length);
  }

  function removeExtra(weekK, id) {
    const sh = shoppingState(weekK);
    sh.extras = sh.extras.filter(e => e.id !== id);
    touchShopping(weekK);
    save();
  }

  // Un rayon inconnu (ancienne sauvegarde, import) tombe dans « Autre » au lieu de disparaître.
  function knownCat(cat) {
    return SEED_CATEGORIES.some(c => c[0] === cat) ? cat : 'autre';
  }

  function extraCat(e) {
    return knownCat(e.cat || guessCategory(e.label));
  }

  function fold(str) {
    return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /* Devine le rayon d'un article libre d'après la base d'ingrédients :
     « 2 tomates » → Fruits & légumes, « lait demi-écrémé » → Crèmerie. */
  function guessCategory(label) {
    const words = fold(label).split(' ').filter(Boolean).map(w => w.replace(/(s|x)$/, ''));
    if (!words.length) return 'autre';
    const text = ' ' + words.join(' ') + ' ';
    const names = ingredients().map(ing => ({
      ing: ing,
      name: ' ' + fold(ing.name).split(' ').filter(Boolean).map(w => w.replace(/(s|x)$/, '')).join(' ') + ' '
    }));
    // D'abord un ingrédient cité en entier (« lait » dans « lait demi-écrémé »)…
    let best = null;
    names.forEach(n => {
      if (n.name.trim() && text.indexOf(n.name) >= 0 && (!best || n.name.length > best.name.length)) best = n;
    });
    // …sinon un ingrédient qui contient ce qui est tapé (« poulet » → « Blanc de poulet »)
    if (!best) {
      names.forEach(n => {
        if (n.name.indexOf(text) >= 0 && (!best || n.name.length < best.name.length)) best = n;
      });
    }
    return best ? knownCat(best.ing.cat) : 'autre';
  }

  function catLabel(key) {
    const c = SEED_CATEGORIES.find(x => x[0] === key);
    return c ? c[1] : 'Autre';
  }

  /* ---------------- fusion multi-appareils ---------------- */

  function mergeById(a, b) {
    const map = new Map();
    (a || []).forEach(x => map.set(x.id, x));
    (b || []).forEach(x => {
      const cur = map.get(x.id);
      const d = cur ? (x.up || 0) - (cur.up || 0) : 1;
      // à date égale, choix arbitraire mais identique sur tous les appareils
      if (d > 0 || (d === 0 && JSON.stringify(x) > JSON.stringify(cur))) map.set(x.id, x);
    });
    return Array.from(map.values());
  }

  function mergeKeyed(localObj, remoteObj, localMeta, remoteMeta) {
    const out = {}, meta = {};
    const keys = new Set(Object.keys(localObj || {}).concat(Object.keys(remoteObj || {})));
    keys.forEach(k => {
      const lt = (localMeta && localMeta[k]) || 0;
      const rt = (remoteMeta && remoteMeta[k]) || 0;
      const pick = rt > lt ? (remoteObj[k] !== undefined ? remoteObj[k] : localObj[k])
                           : (localObj[k] !== undefined ? localObj[k] : remoteObj[k]);
      out[k] = pick;
      meta[k] = Math.max(lt, rt);
    });
    return { data: out, meta: meta };
  }

  /* Fusion d'une semaine, créneau par créneau : chaque case
     (jour × repas) est prise du côté qui l'a modifiée en dernier. */
  function mergeWeekSlots(lw, rw, lWeekTs, rWeekTs, lSlots, rSlots) {
    const out = emptyWeek();
    const meta = {};
    // La date de semaine ne sert que de repli pour les données d'avant les
    // horodatages par créneau : dès qu'un côté a des créneaux datés, eux seuls
    // comptent, sinon une modification ailleurs dans la semaine ferait gagner
    // à tort des créneaux vides.
    const lHasSlots = !!(lSlots && Object.keys(lSlots).length);
    const rHasSlots = !!(rSlots && Object.keys(rSlots).length);
    DAYS.forEach(([dk]) => MEALS.forEach(([mk]) => {
      const k = dk + '.' + mk;
      const lt = lHasSlots ? (lSlots[k] || 0) : (lWeekTs || 0);
      const rt = rHasSlots ? (rSlots[k] || 0) : (rWeekTs || 0);
      const lv = (lw && lw[dk] && lw[dk][mk]) || [];
      const rv = (rw && rw[dk] && rw[dk][mk]) || [];
      out[dk][mk] = rt > lt ? rv : lv;
      meta[k] = Math.max(lt, rt);
    }));
    return { week: out, slots: meta };
  }

  /* Fusionne un état distant dans l'état local et renvoie le résultat.
     Ne modifie rien : c'est Sync qui décide d'appliquer. */
  function mergeWith(remote) {
    const local = state;
    const lm = local.meta;
    const rm = remote.meta || { weeks: {}, shopping: {}, slots: {}, settings: 0 };
    const lSlots = lm.slots || {}, rSlots = rm.slots || {};

    const weeks = {}, weekMeta = {}, slotMetaOut = {};
    const weekKeys = new Set(Object.keys(local.weeks || {}).concat(Object.keys(remote.weeks || {})));
    weekKeys.forEach(k => {
      const m = mergeWeekSlots(
        (local.weeks || {})[k], (remote.weeks || {})[k],
        (lm.weeks || {})[k], (rm.weeks || {})[k],
        lSlots[k], rSlots[k]
      );
      weeks[k] = m.week;
      slotMetaOut[k] = m.slots;
      weekMeta[k] = Math.max((lm.weeks || {})[k] || 0, (rm.weeks || {})[k] || 0);
    });

    const shop = mergeKeyed(local.shopping, remote.shopping || {}, lm.shopping, rm.shopping);
    const settingsRemoteWins = (rm.settings || 0) > (lm.settings || 0);

    return {
      schema: SCHEMA,
      createdAt: local.createdAt || remote.createdAt,
      ingredients: mergeById(local.ingredients, remote.ingredients),
      recipes: mergeById(local.recipes, remote.recipes),
      weeks: weeks,
      shopping: shop.data,
      settings: settingsRemoteWins ? remote.settings : local.settings,
      meta: {
        weeks: weekMeta,
        slots: slotMetaOut,
        shopping: shop.meta,
        settings: Math.max(lm.settings || 0, rm.settings || 0),
        library: Math.max(lm.library || 0, rm.library || 0)
      }
    };
  }

  function applyState(next) {
    state = migrate(next);
    persist();
    return state;
  }

  /* Signature légère de l'état : permet de savoir si un envoi est nécessaire */
  function fingerprint(s) {
    const src = s || state;
    let h = 0;
    const str = JSON.stringify(src);
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return str.length + ':' + h;
  }

  /* ---------------- export / import ---------------- */

  function exportJSON(pretty) {
    return JSON.stringify(state, null, pretty === false ? 0 : 2);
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

  // Object.assign évaluerait le getter au lieu de le copier : il faut defineProperty
  Object.defineProperty(api, 'state', { get: function () { return state; } });

  Object.assign(api, {
    DAYS: DAYS, MEALS: MEALS, CATEGORIES: SEED_CATEGORIES,
    load: load, save: save, persist: persist, persistSilently: persistSilently,
    uid: uid, round: round, now: now,
    weekKey: weekKey, shiftWeek: shiftWeek, mondayFromKey: mondayFromKey,
    dateOfDay: dateOfDay, todayKeys: todayKeys, emptyWeek: emptyWeek,
    ingredient: ingredient, ingredients: ingredients,
    ingredientPlanned: ingredientPlanned,
    recipe: recipe, recipes: recipes, isBlankRecipe: isBlankRecipe,
    deleteRecipe: deleteRecipe, deleteIngredient: deleteIngredient,
    week: week, hasWeekContent: hasWeekContent, shoppingState: shoppingState,
    touch: touch, touchWeek: touchWeek, touchSlot: touchSlot,
    touchShopping: touchShopping, touchSettings: touchSettings,
    lineBase: lineBase, lineMacros: lineMacros,
    recipeMacros: recipeMacros, entryMacros: entryMacros, mealMacros: mealMacros, dayMacros: dayMacros,
    addMacros: addMacros, zeroMacros: zeroMacros, scaleMacros: scaleMacros,
    shoppingList: shoppingList, removeExtra: removeExtra, catLabel: catLabel, guessCategory: guessCategory,
    mergeWith: mergeWith, applyState: applyState, fingerprint: fingerprint,
    exportJSON: exportJSON, importJSON: importJSON, reset: reset
  });

  return api;
})();
