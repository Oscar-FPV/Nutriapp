'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const js = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
const code = js('seed.js') + js('recipes.js') + js('store.js') +
  '\n;globalThis.out = { Store, LIBRARY_RECIPES, SEED_INGREDIENTS };';

/* Un « téléphone » isolé, avec son propre stockage. */
function phone(saved) {
  const mem = new Map();
  if (saved) mem.set('nutri.data.v1', JSON.stringify(saved));
  const ctx = vm.createContext({
    localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
    alert: m => { throw new Error(m); },
    console, setTimeout, clearTimeout
  });
  vm.runInContext(code, ctx);
  ctx.out.Store.load();
  return Object.assign({ mem }, ctx.out);
}

const plain = x => JSON.parse(JSON.stringify(x));
const total = phone().LIBRARY_RECIPES.length;
const named = (p, n) => p.Store.recipes().filter(r => r.name === n);

/* Données de l'ancienne version : sans bibliothèque ni objectifs, trois repas. */
function oldState(recipes, weeks) {
  const s = plain(phone().Store.state);
  s.recipes = recipes;
  s.weeks = weeks || {};
  s.meta = { weeks: {}, slots: {}, shopping: {}, settings: 0 };
  s.settings = { defaultPortions: 2 };
  const fresh = ['ing_s_merguez', 'ing_s_navet', 'ing_s_vin_rouge', 'ing_s_burrata'];
  s.ingredients = s.ingredients.filter(i => !fresh.includes(i.id));
  return s;
}
const blank = (id, name) => ({ id, name, portions: 2, items: [], steps: [], up: 1000 });

function sync(from, to) { to.Store.applyState(to.Store.mergeWith(plain(from.Store.state))); }

test('chaque recette fournie est complète et plausible', () => {
  const p = phone();
  assert.equal(total, 34);
  p.LIBRARY_RECIPES.forEach(lib => {
    const rec = named(p, lib.name)[0];
    assert.ok(rec, lib.name);
    assert.equal(rec.items.length, lib.items.length);
    assert.ok(rec.steps.length >= 3, lib.name);
    lib.items.forEach(([name, , measure], i) => {
      const row = p.SEED_INGREDIENTS.find(r => r[0] === name);
      assert.ok(row, lib.name + ' : ' + name);
      if (measure) assert.equal(rec.items[i].measure, measure, lib.name + ' : ' + name);
      assert.ok(p.Store.lineBase(rec.items[i]) > 0);
    });
    const m = p.Store.recipeMacros(rec).per;
    assert.ok(m.kcal > 300 && m.kcal < 1100, lib.name + ' ' + m.kcal);
  });
});

test('valeurs nutritionnelles cohérentes (4/4/9) pour les ingrédients', () => {
  // alcool et fibres exclus du calcul
  const skip = /^(Vin|Feuille de nori|Noix de muscade|Cannelle|Cumin|Curcuma|Paprika|Curry|Poivre|Ras el)/;
  phone().SEED_INGREDIENTS.filter(r => !skip.test(r[0]) && r[3] > 60).forEach(r => {
    const calc = r[4] * 4 + r[5] * 4 + r[6] * 9;
    assert.ok(Math.abs(calc - r[3]) / r[3] < 0.3, r[0] + ' : ' + r[3] + ' / ' + calc);
  });
});

test('aucun nom ni alias ne désigne deux recettes', () => {
  // chaque nom, créé vide, doit être rempli sans ajouter de doublon
  const lib = phone().LIBRARY_RECIPES;
  lib.forEach(l => [l.name].concat(l.alias).forEach(name => {
    const p = phone(oldState([blank('rec_x', name)]));
    assert.equal(p.Store.recipes().length, total, name);
    assert.equal(p.Store.recipe('rec_x').items.length, l.items.length, name);
  }));
});

test('la liste demandée est entièrement couverte, sans doublon', () => {
  const asked = ['Couscous', 'Quiche sans pâte', 'Croque monsieur', 'Raclette', 'Blanquette', 'Moussaka', 'Ramen',
    'Sushi', 'Bricks', 'Paupiettes', 'Filet mignon', 'Bœuf bourguignon', 'Tartare', 'Pâtes carbo', 'Lasagnes',
    'Pâtes burrata', 'Steak', 'Poulet poivrons curry coco', 'Bruschetta', 'Pizza', 'Salade de pates', 'Risotto',
    'Crêpes bretonnes', 'Gratin dauphinois', 'Cordon bleu', 'Pâtes bolognaises', 'Fêta saumon four', 'Pâtes saumon',
    'Pâtes pesto poulet', 'Pâtes crevettes', 'Escalopes panées', 'Salade ceasar', 'Pdt écrasées airfryer', 'Riz cantonais'];
  const p = phone(oldState(asked.map((n, i) => blank('rec_' + i, n + ' '))));
  assert.equal(p.Store.recipes().length, 34);
  assert.ok(p.Store.recipes().every(r => r.items.length && !r.id.startsWith('rec_s_')));
});

test('une recette déjà remplie ou inconnue reste intacte', () => {
  const mine = { id: 'rec_a', name: 'couscous', portions: 3, items: [{ ing: 'ing_s_tomate', qty: 5, measure: '' }], steps: [], up: 5 };
  const noted = { id: 'rec_b', name: 'Pizza', portions: 2, items: [], steps: ['Recette de mamie'], up: 5 };
  const p = phone(oldState([mine, noted, blank('rec_c', 'Plat mystère')]));
  assert.deepEqual(plain(p.Store.recipe('rec_a')), mine);
  assert.deepEqual(plain(p.Store.recipe('rec_b')), noted);
  assert.equal(p.Store.recipe('rec_c').items.length, 0);
  assert.equal(p.Store.recipes().length, total + 1);
});

test('copies vides du même nom : une seule reste, le planning suit', () => {
  const w = phone().Store.emptyWeek();
  w.lun.midi = [{ rid: 'rec_2', port: 1 }];
  const p = phone(oldState([blank('rec_1', 'Ramen'), blank('rec_2', 'ramen')], { '2026-W50': plain(w) }));
  assert.equal(p.Store.recipes().length, total);
  assert.equal(p.Store.state.weeks['2026-W50'].lun.midi[0].rid, 'rec_1');
});

test('recharger ne change rien et une recette supprimée ne revient pas', () => {
  const a = phone(oldState([blank('rec_1', 'Ramen')]));
  a.Store.deleteRecipe('rec_s_pizza');
  a.Store.deleteRecipe('rec_1');
  const b = phone(plain(a.Store.state));
  assert.deepEqual(plain(b.Store.state), plain(a.Store.state));
  assert.equal(b.Store.recipes().length, total - 2);
});

test('deux téléphones convergent sans doublon', () => {
  const a = phone(oldState([blank('rec_1', 'Couscous'), blank('rec_9', 'Pizza')]));
  const b = phone();                     // appareil neuf, déjà planifié avant la synchro
  b.Store.week('2026-W50').mar.soir.push({ rid: 'rec_s_couscous', port: 1 });
  b.Store.touchSlot('2026-W50', 'mar', 'soir');
  sync(a, b); sync(b, a); sync(a, b);
  assert.equal(a.Store.recipes().length, total);
  assert.equal(b.Store.recipes().length, total);
  assert.equal(a.Store.state.weeks['2026-W50'].mar.soir[0].rid, 'rec_1');
  const byId = s => plain(s.recipes).sort((x, y) => (x.id < y.id ? -1 : 1));
  assert.deepEqual(byId(a.Store.state), byId(b.Store.state));
});

test('fusion : deux créneaux différents, dont la collation, sont conservés', () => {
  const a = phone(), b = phone();
  a.Store.week('2026-W50').lun.coll.push({ ing: 'ing_s_banane', qty: 1, measure: 'pièce' });
  a.Store.touchSlot('2026-W50', 'lun', 'coll');
  b.Store.week('2026-W50').lun.soir.push({ rid: 'rec_s_pizza', port: 1 });
  b.Store.touchSlot('2026-W50', 'lun', 'soir');
  sync(a, b);
  assert.equal(b.Store.week('2026-W50').lun.coll.length, 1);
  assert.equal(b.Store.week('2026-W50').lun.soir.length, 1);
});

test('un aliment seul compte dans les macros', () => {
  const p = phone(), wk = '2026-W50';
  p.Store.week(wk).lun.coll.push({ ing: 'ing_s_banane', qty: 2, measure: 'pièce' });
  assert.equal(Math.round(p.Store.dayMacros(wk, 'lun').kcal), 214); // 240 g × 89
  assert.ok(p.Store.ingredientPlanned('ing_s_banane'));
});

test('anciennes données : objectifs ajoutés, objectifs synchronisés', () => {
  const a = phone(oldState([])), b = phone();
  assert.equal(a.Store.state.settings.goals.kcal, 0);
  a.Store.state.settings.goals.kcal = 2000;
  a.Store.touchSettings();
  sync(a, b);
  assert.equal(b.Store.state.settings.goals.kcal, 2000);
});

test('données illisibles : une copie de secours est gardée', () => {
  const p = phone({ ingredients: 3 });
  assert.equal(p.mem.get('nutri.data.v1.secours'), '{"ingredients":3}');
});

test('courses : seulement les articles ajoutés à la main, rangés par rayon', () => {
  const p = phone(), wk = '2026-W50';
  p.Store.week(wk).lun.midi.push({ rid: 'rec_s_pizza', port: 2 });
  assert.equal(p.Store.shoppingList(wk).length, 0);
  p.Store.shoppingState(wk).extras.push(
    { id: 'a', label: 'Papier toilette', cat: 'autre' }, { id: 'b', label: '2 tomates' });
  assert.deepEqual(plain(p.Store.shoppingList(wk)).map(g => [g.cat, g.extras[0].id]), [['legumes', 'b'], ['autre', 'a']]);
  p.Store.removeExtra(wk, 'b');
  assert.equal(p.Store.shoppingList(wk).length, 1);
  assert.ok(p.Store.state.meta.shopping[wk] > 0);
});
