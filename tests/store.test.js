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
  delete s.menus; delete s.dishes;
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

test('données illisibles : une copie de secours est gardée', () => {
  const p = phone({ ingredients: 3 });
  assert.equal(p.mem.get('nutri.data.v1.secours'), '{"ingredients":3}');
});

const names = p => plain(p.Store.dishes().map(t => p.Store.recipe(t.rid).name));
const THIS = phone().Store.weekKey(new Date());
const shift = n => phone().Store.shiftWeek(THIS, n);

test('menus : ajouter, retirer, vider, et tout garder au rechargement', () => {
  const p = phone();
  assert.deepEqual(names(p), []);
  p.Store.addDish('rec_s_ramen');
  p.Store.addDish('rec_s_pizza');
  assert.deepEqual(names(phone(plain(p.Store.state))).sort(), ['Pizza', 'Ramen']);
  p.Store.removeDish(p.Store.dishes().find(t => t.rid === 'rec_s_ramen').id);
  assert.deepEqual(names(p), ['Pizza']);
  p.Store.clearDishes();
  assert.deepEqual(names(phone(plain(p.Store.state))), []);
});

test('menus : les tuiles par semaine (v1.3) sont reprises sans répétition', () => {
  const s = plain(phone().Store.state);
  delete s.dishes;
  s.menus = {
    [shift(-1)]: [{ id: 'm1', rid: 'rec_s_risotto', at: 1, up: 1 }],
    [THIS]: [{ id: 'm3', rid: 'rec_s_pizza', at: 9, up: 1 }, { id: 'm2', rid: 'rec_s_ramen', at: 2, up: 1 }, { id: 'm4', del: true, up: 5 }],
    [shift(1)]: [{ id: 'm5', rid: 'rec_s_ramen', at: 3, up: 1 }, { id: 'm6', rid: 'rec_s_steak', at: 4, up: 1 }]
  };
  const a = phone(s), b = phone(s);
  assert.deepEqual(names(a), ['Ramen', 'Pizza', 'Steak']);
  a.Store.removeDish('m2');
  sync(a, b);
  assert.deepEqual(names(b), ['Pizza', 'Steak']);
});

test('menus : le tout premier planning par jour est repris', () => {
  const w = plain(phone().Store.emptyWeek());
  w.lun.midi = [{ rid: 'rec_1', port: 1 }];
  w.mar.soir = [{ rid: 'rec_1', port: 2 }, { rid: 'rec_2', port: 1 }];
  const old = oldState([blank('rec_1', 'Couscous'), blank('rec_2', 'Pizza')], { [THIS]: w });
  assert.deepEqual(names(phone(old)), ['Couscous', 'Pizza']);
});

test('menus : deux téléphones, dont un resté sur une ancienne version', () => {
  const a = phone(), b = phone();
  a.Store.addDish('rec_s_ramen');
  sync(a, b);
  b.Store.addDish('rec_s_pizza');
  a.Store.clearDishes();
  sync(a, b); sync(b, a);
  assert.deepEqual(names(a), ['Pizza']);
  assert.deepEqual(names(b), ['Pizza']);
  const old = plain(phone().Store.state);
  delete old.dishes; delete old.groceries;
  a.Store.applyState(a.Store.mergeWith(old));
  assert.deepEqual(names(a), ['Pizza']);
});

test('menus : une recette supprimée disparaît, une recette fusionnée suit', () => {
  const a = phone();
  a.Store.addDish('rec_s_ramen');
  a.Store.addDish('rec_s_couscous');
  a.Store.deleteRecipe('rec_s_ramen');
  assert.deepEqual(names(a), ['Couscous']);
  sync(phone(oldState([blank('rec_1', 'Couscous')])), a);
  assert.equal(a.Store.dishes()[0].rid, 'rec_1');
});

const labels = p => plain(p.Store.groceries().map(g => g.label));
const find = (p, label) => p.Store.groceries().find(g => g.label === label).id;

test('courses : ajouter, cocher, décocher, supprimer', () => {
  const p = phone();
  p.Store.addDish('rec_s_pizza');
  assert.deepEqual(labels(p), []);
  p.Store.addGrocery('Savon');
  assert.equal(p.Store.removeCheckedGrocery(find(p, 'Savon')), false);
  assert.equal(p.Store.toggleGrocery(find(p, 'Savon')).checked, true);
  assert.equal(p.Store.removeCheckedGrocery(find(p, 'Savon')), true);
  assert.deepEqual(labels(p), []);
});

test('courses : les listes par semaine sont reprises une seule fois', () => {
  const S = phone().Store, wk = S.weekKey(new Date());
  const old = oldState([]);
  delete old.groceries;
  old.shopping = {
    [S.shiftWeek(wk, -8)]: { extras: [{ id: 'z', label: 'Vieil oubli', checked: false }] },
    [wk]: { extras: [{ id: 'a', label: 'Lait', checked: false }, { id: 'b', label: 'Pain', checked: true }] },
    [S.shiftWeek(wk, 1)]: { extras: [{ id: 'c', label: 'Ail', checked: false }] }
  };
  const a = phone(old), b = phone(old);
  assert.deepEqual(labels(a), ['Lait', 'Ail']);
  a.Store.toggleGrocery('a');
  a.Store.removeCheckedGrocery('a');
  sync(a, b);
  assert.deepEqual(labels(b), ['Ail']);
  assert.deepEqual(labels(phone(plain(a.Store.state))), ['Ail']);
});

test('courses : deux téléphones complètent la liste en même temps', () => {
  const a = phone(), b = phone();
  a.Store.addGrocery('Lait');
  b.Store.addGrocery('Pain');
  sync(a, b); sync(b, a);
  assert.deepEqual(labels(a).sort(), ['Lait', 'Pain']);
  assert.deepEqual(labels(a), labels(b));
});

test('courses : rangées dans l\'ordre des rayons, sans rayon à la fin', () => {
  const p = phone();
  p.Store.addGrocery('Vieux article');
  p.Store.addGrocery('Lessive', 'hygiene');
  p.Store.addGrocery('Pommes', 'legumes');
  p.Store.addGrocery('Eau', 'boissons');
  const view = () => plain(p.Store.groceriesByAisle().map(g => [g.label].concat(g.items.map(i => i.label))));
  assert.deepEqual(view(), [['Boissons', 'Eau'], ['Fruits et légumes', 'Pommes'],
    ['Hygiène / entretien', 'Lessive'], ['Sans rayon', 'Vieux article']]);
  p.Store.updateGrocery(find(p, 'Vieux article'), 'Jus', 'boissons');
  assert.equal(p.Store.groceries().length, 4);
  assert.deepEqual(view()[0].slice(1).sort(), ['Eau', 'Jus']);
  assert.deepEqual(plain(p.Store.AISLES.map(a => a[1])), ['Boissons', 'Animalerie', 'Produits du monde', 'Chips',
    'Épicerie salée', 'Épicerie sucrée', 'Œufs / lait', 'Poisson', 'Viande', 'Fruits et légumes', 'Charcuterie',
    'Fromagerie', 'Hygiène / entretien']);
});

test('courses : un article renommé l\'est aussi sur l\'autre téléphone', () => {
  const a = phone(), b = phone();
  a.Store.addGrocery('Lai', 'sale');
  sync(a, b);
  b.Store.state.groceries[0].up -= 10;
  b.Store.updateGrocery(find(b, 'Lai'), 'Lait', 'oeuf_lait');
  a.Store.state.groceries[0].up -= 10;
  sync(b, a);
  assert.deepEqual(plain(a.Store.groceries().map(g => [g.label, g.aisle])), [['Lait', 'oeuf_lait']]);
});
