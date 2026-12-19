/* Nutri — bibliothèque de recettes fournies avec l'app.

   Elle sert à deux choses (voir applyLibrary dans store.js) :
   - ajouter les recettes absentes, une seule fois ;
   - remplir une recette du même nom créée à la main mais restée vide.
   Une recette qui a déjà du contenu n'est jamais modifiée.

   Format : { name, alias, portions, items, steps }
   - alias : autres noms reconnus comme la même recette (accents, pluriels,
     ordre des mots et petits mots « de », « au »… sont ignorés) ;
   - items : [ nom exact dans seed.js, quantité, mesure pratique (sinon g/ml) ].

   Après un ajout, incrémente LIBRARY_VERSION. */

const LIBRARY_VERSION = 1;

const LIBRARY_RECIPES = [
  {
    name: 'Couscous', alias: ['Couscous poulet merguez', 'Couscous royal', 'Couscous maison'], portions: 4,
    items: [
      ['Semoule de couscous', 280], ['Cuisse de poulet', 4, 'pièce'], ['Merguez', 4, 'pièce'],
      ['Carotte', 3, 'pièce'], ['Courgette', 2, 'pièce'], ['Navet', 3, 'pièce'], ['Oignon', 1, 'pièce'],
      ['Pois chiches (boîte)', 1, 'boîte'], ['Concentré de tomate', 2, 'c. à s.'],
      ['Ras el hanout', 3, 'c. à c.'], ['Bouillon cube', 1, 'cube'], ['Huile d\'olive', 2, 'c. à s.']
    ],
    steps: [
      'Fais dorer le poulet et l\'oignon émincé dans l\'huile, 8 min, dans une grande cocotte.',
      'Ajoute le ras el hanout et le concentré de tomate, mélange 1 min.',
      'Ajoute les carottes et les navets en gros morceaux, le bouillon cube et de l\'eau à hauteur. Couvre et laisse mijoter 25 min.',
      'Ajoute les courgettes et les pois chiches égouttés, poursuis 20 min.',
      'Fais griller les merguez à la poêle, 10 min, jusqu\'à ce qu\'elles soient cuites à cœur.',
      'Fais gonfler la semoule dans le même volume d\'eau bouillante, 5 min à couvert, puis égraine-la.',
      'Sers la semoule avec les légumes, les viandes et le bouillon.'
    ]
  },
  {
    name: 'Quiche sans pâte', alias: ['Quiche sans pâte jambon', 'Quiche sans pâte lardons'], portions: 4,
    items: [
      ['Œuf', 4, 'pièce'], ['Lait demi-écrémé', 400], ['Farine de blé T55', 100],
      ['Jambon blanc', 4, 'tranche'], ['Emmental râpé', 100], ['Courgette', 1, 'pièce'], ['Beurre', 1, 'noisette']
    ],
    steps: [
      'Préchauffe le four à 180 °C et beurre un moule.',
      'Râpe la courgette et presse-la pour retirer l\'eau.',
      'Fouette les œufs avec la farine, puis verse le lait petit à petit.',
      'Ajoute le jambon en dés, la courgette et l\'emmental. Sale légèrement et poivre.',
      'Verse dans le moule et enfourne 40 à 45 min : le dessus doit être doré et le centre pris.',
      'Laisse tiédir 10 min avant de couper.'
    ]
  },
  {
    name: 'Croque-monsieur', alias: ['Croque'], portions: 2,
    items: [
      ['Pain de mie', 8, 'tranche'], ['Jambon blanc', 4, 'tranche'], ['Emmental râpé', 80],
      ['Crème fraîche épaisse 30%', 2, 'c. à s.'], ['Moutarde', 2, 'c. à c.'], ['Salade verte', 1, 'sachet']
    ],
    steps: [
      'Préchauffe le four à 200 °C.',
      'Mélange la crème et la moutarde, puis tartine 4 tranches de pain.',
      'Ajoute une tranche de jambon et un peu d\'emmental, puis referme.',
      'Répartis le reste d\'emmental sur le dessus.',
      'Enfourne 12 min, jusqu\'à ce que le fromage soit doré. Sers avec la salade.'
    ]
  },
  {
    name: 'Raclette', alias: ['Raclette maison'], portions: 4,
    items: [
      ['Pomme de terre', 1000], ['Fromage à raclette', 600], ['Jambon blanc', 4, 'tranche'],
      ['Jambon cru', 8, 'tranche'], ['Cornichons', 12, 'pièce'], ['Salade verte', 1, 'sachet']
    ],
    steps: [
      'Fais cuire les pommes de terre avec la peau dans l\'eau salée, 20 à 25 min.',
      'Dispose la charcuterie, les cornichons et la salade sur la table.',
      'Fais fondre le fromage dans les poêlons de l\'appareil à raclette.',
      'Verse le fromage fondu sur les pommes de terre chaudes.'
    ]
  },
  {
    name: 'Blanquette de veau', alias: ['Blanquette'], portions: 4,
    items: [
      ['Veau à blanquette', 800], ['Carotte', 4, 'pièce'], ['Champignon de Paris', 250], ['Oignon', 1, 'pièce'],
      ['Poireau', 1, 'pièce'], ['Bouillon cube', 1, 'cube'], ['Bouquet garni', 1, 'pièce'], ['Beurre', 40],
      ['Farine de blé T55', 40], ['Crème fraîche épaisse 30%', 100], ['Citron', 0.5, 'pièce'],
      ['Riz basmati (cru)', 240]
    ],
    steps: [
      'Mets le veau dans une cocotte, couvre d\'eau froide, porte à ébullition et retire l\'écume.',
      'Ajoute les carottes, le poireau, l\'oignon, le bouillon cube et le bouquet garni. Laisse mijoter 1 h 30 à couvert.',
      'Ajoute les champignons émincés et poursuis 15 min.',
      'Fais fondre le beurre dans une casserole, ajoute la farine et mélange 2 min. Verse 500 ml de bouillon filtré en fouettant.',
      'Hors du feu, ajoute la crème et le jus de citron, sale et poivre.',
      'Égoutte la viande et les légumes, nappe-les de sauce et sers avec le riz cuit.'
    ]
  },
  {
    name: 'Moussaka', alias: ['Moussaka maison'], portions: 4,
    items: [
      ['Aubergine', 3, 'pièce'], ['Steak haché 5%', 500], ['Oignon', 1, 'pièce'], ['Ail', 2, 'gousse'],
      ['Tomates concassées', 1, 'boîte'], ['Cannelle', 0.5, 'c. à c.'], ['Huile d\'olive', 3, 'c. à s.'],
      ['Beurre', 40], ['Farine de blé T55', 40], ['Lait demi-écrémé', 500], ['Emmental râpé', 80]
    ],
    steps: [
      'Coupe les aubergines en rondelles, huile-les et enfourne-les 25 min à 200 °C.',
      'Fais revenir l\'oignon et l\'ail, ajoute la viande et fais-la bien cuire.',
      'Ajoute les tomates et la cannelle, laisse mijoter 15 min. Sale et poivre.',
      'Prépare la béchamel : fais fondre le beurre, ajoute la farine, puis le lait en fouettant jusqu\'à épaississement.',
      'Alterne aubergines et viande dans un plat, termine par la béchamel et l\'emmental.',
      'Enfourne 35 min à 180 °C et laisse reposer 10 min.'
    ]
  },
  {
    name: 'Ramen', alias: ['Ramen poulet', 'Ramen maison'], portions: 2,
    items: [
      ['Nouilles chinoises', 160], ['Filet de poulet', 2, 'filet'], ['Œuf', 2, 'pièce'],
      ['Champignon de Paris', 120], ['Carotte', 1, 'pièce'], ['Oignon nouveau', 2, 'pièce'],
      ['Ail', 1, 'gousse'], ['Gingembre frais', 1, 'morceau'], ['Bouillon cube', 1, 'cube'],
      ['Sauce soja', 3, 'c. à s.'], ['Huile de sésame', 1, 'c. à s.']
    ],
    steps: [
      'Fais revenir l\'ail et le gingembre hachés dans l\'huile de sésame, 1 min.',
      'Ajoute 1 litre d\'eau, le bouillon cube et la sauce soja. Porte à frémissement.',
      'Ajoute le poulet entier et laisse cuire 15 min à feu doux, puis tranche-le.',
      'Ajoute la carotte en bâtonnets et les champignons émincés, 5 min.',
      'Fais cuire les œufs 7 min dans l\'eau bouillante, puis écale-les.',
      'Fais cuire les nouilles selon le paquet et répartis-les dans deux bols.',
      'Verse le bouillon, ajoute le poulet, les œufs coupés en deux et l\'oignon nouveau.'
    ]
  },
  {
    name: 'Sushi', alias: ['Sushis maison', 'Makis', 'Sushi saumon'], portions: 2,
    items: [
      ['Riz à sushi (cru)', 180], ['Vinaigre de riz', 3, 'c. à s.'], ['Sucre', 1, 'c. à s.'],
      ['Filet de saumon', 200], ['Avocat', 1, 'pièce'], ['Concombre', 0.5, 'pièce'],
      ['Feuille de nori', 4, 'feuille'], ['Sauce soja', 2, 'c. à s.']
    ],
    steps: [
      'Utilise un saumon prévu pour être mangé cru, congelé au moins 7 jours dans un congélateur domestique puis décongelé au réfrigérateur.',
      'Rince le riz jusqu\'à ce que l\'eau soit claire, puis fais-le cuire 12 min à couvert avec 220 ml d\'eau. Laisse reposer 10 min.',
      'Mélange le vinaigre, le sucre et une pincée de sel, puis incorpore au riz. Laisse tiédir.',
      'Coupe le saumon, l\'avocat et le concombre en bâtonnets.',
      'Étale le riz sur les feuilles de nori en laissant 2 cm libres, ajoute la garniture et roule en serrant.',
      'Coupe chaque rouleau en 6 à 8 avec un couteau mouillé. Sers aussitôt avec la sauce soja.'
    ]
  },
  {
    name: 'Bricks', alias: ['Bricks au bœuf', 'Brick', 'Bricks viande hachée'], portions: 2,
    items: [
      ['Feuille de brick', 6, 'feuille'], ['Steak haché 5%', 250], ['Oignon', 1, 'pièce'],
      ['Œuf', 1, 'pièce'], ['Emmental râpé', 50], ['Persil', 0.5, 'botte'], ['Cumin', 1, 'c. à c.'],
      ['Huile d\'olive', 2, 'c. à s.'], ['Salade verte', 1, 'sachet']
    ],
    steps: [
      'Préchauffe le four à 200 °C.',
      'Fais revenir l\'oignon haché, ajoute la viande et le cumin, et fais bien cuire.',
      'Hors du feu, ajoute l\'œuf battu, l\'emmental et le persil. Sale et poivre.',
      'Plie chaque feuille en deux, dépose de la farce au bout et replie en triangle.',
      'Badigeonne d\'huile et enfourne 12 à 15 min en retournant à mi-cuisson. Sers avec la salade.'
    ]
  },
  {
    name: 'Paupiettes de veau', alias: ['Paupiettes', 'Paupiettes de dinde'], portions: 4,
    items: [
      ['Paupiette de veau', 4, 'pièce'], ['Champignon de Paris', 300], ['Carotte', 3, 'pièce'],
      ['Oignon', 1, 'pièce'], ['Vin blanc sec', 1.5, 'verre'], ['Bouillon cube', 1, 'cube'],
      ['Crème fraîche épaisse 30%', 3, 'c. à s.'], ['Huile d\'olive', 1, 'c. à s.'], ['Pâtes sèches', 280]
    ],
    steps: [
      'Fais dorer les paupiettes sur toutes les faces dans l\'huile, puis réserve-les.',
      'Fais revenir l\'oignon, les carottes en rondelles et les champignons, 5 min.',
      'Remets la viande, ajoute le vin blanc, le bouillon cube et 250 ml d\'eau.',
      'Couvre et laisse mijoter 40 min. La farce doit être cuite à cœur.',
      'Ajoute la crème, poivre et sers avec les pâtes cuites.'
    ]
  },
  {
    name: 'Filet mignon à la moutarde', alias: ['Filet mignon', 'Filet mignon de porc', 'Filet mignon moutarde'], portions: 4,
    items: [
      ['Filet mignon de porc', 600], ['Moutarde', 3, 'c. à s.'], ['Crème liquide légère 15%', 1, 'brique'],
      ['Échalote', 2, 'pièce'], ['Miel', 1, 'c. à s.'], ['Huile d\'olive', 1, 'c. à s.'],
      ['Pomme de terre', 700], ['Haricots verts', 400]
    ],
    steps: [
      'Fais cuire les pommes de terre 20 min et les haricots verts 10 min dans l\'eau salée.',
      'Fais dorer le filet mignon entier dans l\'huile, 8 min, puis réserve-le.',
      'Fais revenir les échalotes, ajoute la moutarde, le miel et la crème.',
      'Remets la viande, couvre et laisse cuire 20 à 25 min à feu doux.',
      'Laisse reposer 5 min, tranche et nappe de sauce. Sers avec les légumes.'
    ]
  },
  {
    name: 'Bœuf bourguignon', alias: ['Bourguignon'], portions: 4,
    items: [
      ['Bœuf à braiser (paleron)', 800], ['Vin rouge', 500], ['Lardons fumés', 100],
      ['Carotte', 4, 'pièce'], ['Oignon', 2, 'pièce'], ['Ail', 2, 'gousse'], ['Champignon de Paris', 250],
      ['Farine de blé T55', 2, 'c. à s.'], ['Bouquet garni', 1, 'pièce'], ['Bouillon cube', 1, 'cube'],
      ['Huile d\'olive', 1, 'c. à s.'], ['Pomme de terre', 700]
    ],
    steps: [
      'Fais dorer le bœuf en gros cubes dans l\'huile, en plusieurs fois, puis réserve-le.',
      'Fais revenir les lardons, les oignons et les carottes, 5 min.',
      'Remets la viande, saupoudre de farine et mélange 2 min.',
      'Ajoute le vin, 250 ml d\'eau, le bouillon cube, l\'ail et le bouquet garni.',
      'Couvre et laisse mijoter 2 h 30 à feu très doux.',
      'Ajoute les champignons et poursuis 30 min. Sers avec les pommes de terre vapeur.'
    ]
  },
  {
    name: 'Tartare de bœuf', alias: ['Tartare', 'Steak tartare'], portions: 2,
    items: [
      ['Bœuf à tartare', 320], ['Échalote', 1, 'pièce'], ['Câpres', 1, 'c. à s.'], ['Cornichons', 4, 'pièce'],
      ['Moutarde', 2, 'c. à c.'], ['Ketchup', 1, 'c. à s.'], ['Sauce Worcestershire', 1, 'c. à c.'],
      ['Huile d\'olive', 1, 'c. à s.'], ['Persil', 0.25, 'botte'], ['Pomme de terre', 400], ['Salade verte', 1, 'sachet']
    ],
    steps: [
      'Demande au boucher une viande pour tartare, garde-la au froid et mange-la le jour même.',
      'Coupe les pommes de terre en frites, ajoute la moitié de l\'huile et enfourne 30 min à 210 °C.',
      'Hache finement l\'échalote, les câpres, les cornichons et le persil.',
      'Mélange la moutarde, le ketchup, la sauce Worcestershire et le reste d\'huile.',
      'Coupe la viande au couteau au dernier moment, mélange le tout, sale et poivre.',
      'Sers aussitôt avec les frites et la salade.'
    ]
  },
  {
    name: 'Pâtes carbonara', alias: ['Pâtes carbo', 'Carbonara', 'Carbo', 'Spaghetti carbonara', 'Pâtes à la carbonara'], portions: 2,
    items: [
      ['Pâtes sèches', 180], ['Lardons fumés', 120], ['Œuf', 3, 'pièce'], ['Parmesan râpé', 50]
    ],
    steps: [
      'Fais cuire les pâtes al dente et garde une louche d\'eau de cuisson.',
      'Fais dorer les lardons à sec dans une grande poêle.',
      'Fouette les œufs avec le parmesan et beaucoup de poivre.',
      'Hors du feu, mélange les pâtes égouttées aux lardons, puis ajoute les œufs.',
      'Remue vite avec un peu d\'eau de cuisson pour obtenir une sauce crémeuse. Sers aussitôt.'
    ]
  },
  {
    name: 'Lasagnes', alias: ['Lasagnes bolognaise', 'Lasagnes bœuf', 'Lasagnes maison'], portions: 4,
    items: [
      ['Plaques à lasagnes', 12, 'plaque'], ['Steak haché 5%', 500], ['Tomates concassées', 2, 'boîte'],
      ['Concentré de tomate', 2, 'c. à s.'], ['Oignon', 1, 'pièce'], ['Carotte', 1, 'pièce'], ['Ail', 2, 'gousse'],
      ['Huile d\'olive', 1, 'c. à s.'], ['Beurre', 40], ['Farine de blé T55', 40], ['Lait demi-écrémé', 500],
      ['Emmental râpé', 80], ['Herbes de Provence', 1, 'c. à c.']
    ],
    steps: [
      'Fais revenir l\'oignon, la carotte et l\'ail hachés dans l\'huile, ajoute la viande et fais-la bien cuire.',
      'Ajoute les tomates, le concentré et les herbes. Laisse mijoter 25 min.',
      'Prépare la béchamel : fais fondre le beurre, ajoute la farine, puis le lait en fouettant jusqu\'à épaississement.',
      'Dans un plat, alterne sauce, plaques et béchamel. Termine par la béchamel et l\'emmental.',
      'Enfourne 35 min à 180 °C et laisse reposer 10 min.'
    ]
  },
  {
    name: 'Pâtes burrata', alias: ['Pâtes à la burrata', 'Pâtes tomates burrata'], portions: 2,
    items: [
      ['Pâtes sèches', 180], ['Burrata', 1, 'pièce'], ['Tomate cerise', 300], ['Ail', 1, 'gousse'],
      ['Basilic', 0.5, 'botte'], ['Huile d\'olive', 1, 'c. à s.']
    ],
    steps: [
      'Fais cuire les pâtes al dente et garde une louche d\'eau de cuisson.',
      'Fais revenir l\'ail dans l\'huile, ajoute les tomates cerises et laisse-les éclater 10 min.',
      'Ajoute les pâtes et un peu d\'eau de cuisson, mélange 1 min.',
      'Sers avec la burrata ouverte sur le dessus et le basilic. Sale et poivre.'
    ]
  },
  {
    name: 'Steak', alias: ['Steak haricots verts', 'Steak haché', 'Steak frites'], portions: 2,
    items: [
      ['Steak haché 5%', 2, 'steak'], ['Pomme de terre', 400], ['Haricots verts', 300],
      ['Huile d\'olive', 1.5, 'c. à s.'], ['Ail', 1, 'gousse']
    ],
    steps: [
      'Coupe les pommes de terre en quartiers, ajoute 1 c. à s. d\'huile et enfourne 30 min à 210 °C.',
      'Fais cuire les haricots verts 10 min dans l\'eau salée, puis fais-les sauter avec l\'ail.',
      'Fais cuire les steaks à la poêle avec le reste d\'huile, 3 à 4 min par face, jusqu\'à ce qu\'ils soient cuits à cœur.',
      'Sale, poivre et sers aussitôt.'
    ]
  },
  {
    name: 'Poulet poivrons curry coco', alias: ['Poulet curry coco', 'Poulet coco curry poivron', 'Curry de poulet coco'], portions: 2,
    items: [
      ['Filet de poulet', 2, 'filet'], ['Poivron', 2, 'pièce'], ['Oignon', 1, 'pièce'], ['Ail', 1, 'gousse'],
      ['Lait de coco', 200], ['Curry en poudre', 3, 'c. à c.'], ['Huile d\'olive', 1, 'c. à s.'],
      ['Riz basmati (cru)', 140], ['Coriandre', 0.25, 'botte']
    ],
    steps: [
      'Fais revenir l\'oignon et les poivrons en lanières dans l\'huile, 8 min.',
      'Ajoute le poulet en morceaux et l\'ail, fais dorer 5 min.',
      'Ajoute le curry, mélange 1 min, puis verse le lait de coco.',
      'Laisse mijoter 12 à 15 min. Sale et poivre.',
      'Fais cuire le riz pendant ce temps. Sers avec la coriandre.'
    ]
  },
  {
    name: 'Bruschetta', alias: ['Bruschetta tomate mozzarella'], portions: 2,
    items: [
      ['Pain de campagne', 4, 'tranche'], ['Tomate', 3, 'pièce'], ['Mozzarella', 1, 'boule'],
      ['Jambon cru', 4, 'tranche'], ['Ail', 1, 'gousse'], ['Basilic', 0.5, 'botte'],
      ['Huile d\'olive', 1.5, 'c. à s.'], ['Roquette', 0.5, 'sachet']
    ],
    steps: [
      'Coupe les tomates en petits dés, ajoute l\'huile et le basilic, sale et poivre.',
      'Fais griller le pain, puis frotte-le avec l\'ail.',
      'Répartis les tomates et la mozzarella en tranches.',
      'Passe 5 min sous le gril du four, puis ajoute le jambon cru. Sers avec la roquette.'
    ]
  },
  {
    name: 'Pizza', alias: ['Pizza maison', 'Pizza jambon champignons', 'Pizza reine'], portions: 2,
    items: [
      ['Pâte à pizza', 1, 'rouleau'], ['Tomates concassées', 150], ['Mozzarella', 1, 'boule'],
      ['Jambon blanc', 2, 'tranche'], ['Champignon de Paris', 100], ['Olives vertes', 1, 'poignée'],
      ['Herbes de Provence', 1, 'c. à c.']
    ],
    steps: [
      'Préchauffe le four à 240 °C avec la plaque à l\'intérieur.',
      'Étale la pâte sur du papier cuisson.',
      'Répartis les tomates bien égouttées et les herbes, puis le jambon, les champignons et la mozzarella.',
      'Glisse la pizza sur la plaque chaude et fais cuire 10 à 12 min. Ajoute les olives à la sortie du four.'
    ]
  },
  {
    name: 'Salade de pâtes', alias: ['Salade de pâtes thon', 'Pâtes en salade'], portions: 2,
    items: [
      ['Pâtes sèches', 150], ['Thon au naturel', 1, 'boîte'], ['Tomate cerise', 200], ['Concombre', 0.5, 'pièce'],
      ['Maïs (boîte)', 1, 'boîte'], ['Feta', 80], ['Huile d\'olive', 2, 'c. à s.'], ['Vinaigre balsamique', 1, 'c. à s.'],
      ['Basilic', 0.25, 'botte']
    ],
    steps: [
      'Fais cuire les pâtes, rince-les à l\'eau froide et égoutte-les bien.',
      'Coupe les tomates, le concombre et la feta.',
      'Mélange l\'huile, le vinaigre, du sel et du poivre.',
      'Mélange le tout avec le thon et le maïs égouttés. Laisse 30 min au frais et ajoute le basilic.'
    ]
  },
  {
    name: 'Risotto', alias: ['Risotto champignons', 'Risotto aux champignons'], portions: 2,
    items: [
      ['Riz arborio (cru)', 160], ['Champignon de Paris', 250], ['Échalote', 1, 'pièce'],
      ['Vin blanc sec', 1, 'verre'], ['Bouillon cube', 1, 'cube'], ['Parmesan râpé', 40],
      ['Beurre', 20], ['Huile d\'olive', 1, 'c. à s.']
    ],
    steps: [
      'Prépare 700 ml de bouillon et garde-le chaud.',
      'Fais dorer les champignons émincés, puis réserve-les.',
      'Fais revenir l\'échalote dans l\'huile, ajoute le riz et remue 2 min.',
      'Verse le vin blanc et laisse-le s\'évaporer.',
      'Ajoute le bouillon louche par louche en remuant, 18 à 20 min.',
      'Hors du feu, ajoute le beurre, le parmesan et les champignons. Couvre 2 min et sers.'
    ]
  },
  {
    name: 'Crêpes bretonnes', alias: ['Galettes bretonnes', 'Galettes de sarrasin', 'Crêpes salées', 'Galettes complètes'], portions: 2,
    items: [
      ['Farine de sarrasin', 130], ['Œuf', 5, 'pièce'], ['Jambon blanc', 4, 'tranche'],
      ['Emmental râpé', 80], ['Beurre', 20], ['Salade verte', 1, 'sachet']
    ],
    steps: [
      'Mélange la farine, une pincée de sel et 1 œuf, puis verse 300 ml d\'eau petit à petit en fouettant.',
      'Laisse reposer la pâte au moins 1 h au frais.',
      'Fais cuire 4 galettes dans une poêle bien chaude et beurrée, 2 min par face.',
      'Garnis chaque galette d\'emmental, d\'une tranche de jambon et d\'un œuf cassé au centre.',
      'Replie les bords et laisse cuire jusqu\'à ce que l\'œuf soit pris. Sers avec la salade.'
    ]
  },
  {
    name: 'Gratin dauphinois', alias: ['Gratin pommes de terre'], portions: 4,
    items: [
      ['Pomme de terre', 1000], ['Lait entier', 400], ['Crème fraîche épaisse 30%', 200],
      ['Ail', 1, 'gousse'], ['Beurre', 1, 'noisette'], ['Noix de muscade', 0.5, 'c. à c.']
    ],
    steps: [
      'Préchauffe le four à 160 °C. Frotte un plat avec l\'ail et beurre-le.',
      'Coupe les pommes de terre en rondelles de 3 mm, sans les rincer.',
      'Fais chauffer le lait et la crème avec la muscade, du sel et du poivre.',
      'Ajoute les pommes de terre et laisse frémir 10 min.',
      'Verse dans le plat et enfourne 1 h, jusqu\'à ce que le dessus soit doré.'
    ]
  },
  {
    name: 'Cordon bleu', alias: ['Cordon bleu maison', 'Cordons bleus'], portions: 2,
    items: [
      ['Escalope de dinde', 2, 'escalope'], ['Jambon blanc', 2, 'tranche'], ['Fromage à raclette', 2, 'tranche'],
      ['Œuf', 1, 'pièce'], ['Farine de blé T55', 2, 'c. à s.'], ['Chapelure', 50],
      ['Huile d\'olive', 2, 'c. à s.'], ['Haricots verts', 300]
    ],
    steps: [
      'Aplatis les escalopes entre deux feuilles de papier cuisson.',
      'Dépose une tranche de jambon et de fromage sur chacune, replie et maintiens avec un pic en bois.',
      'Passe-les dans la farine, l\'œuf battu, puis la chapelure.',
      'Fais dorer 3 min par face dans l\'huile, puis termine 12 min au four à 180 °C.',
      'Vérifie que la dinde est cuite à cœur et sers avec les haricots verts.'
    ]
  },
  {
    name: 'Pâtes bolognaise', alias: ['Pâtes bolo', 'Bolognaise', 'Spaghetti bolognaise', 'Spaghetti bolo'], portions: 4,
    items: [
      ['Pâtes sèches', 320], ['Steak haché 5%', 400], ['Tomates concassées', 2, 'boîte'],
      ['Concentré de tomate', 2, 'c. à s.'], ['Oignon', 1, 'pièce'], ['Carotte', 2, 'pièce'], ['Ail', 2, 'gousse'],
      ['Huile d\'olive', 1, 'c. à s.'], ['Herbes de Provence', 1, 'c. à c.'], ['Parmesan râpé', 40]
    ],
    steps: [
      'Fais revenir l\'oignon, les carottes et l\'ail hachés finement dans l\'huile, 8 min.',
      'Ajoute la viande et fais-la bien cuire en l\'émiettant.',
      'Ajoute les tomates, le concentré et les herbes. Laisse mijoter 40 min à feu doux.',
      'Fais cuire les pâtes, nappe de sauce et ajoute le parmesan.'
    ]
  },
  {
    name: 'Saumon feta au four', alias: ['Fêta saumon four', 'Saumon feta', 'Saumon au four feta'], portions: 2,
    items: [
      ['Filet de saumon', 2, 'pavé'], ['Feta', 100], ['Tomate cerise', 250], ['Courgette', 1, 'pièce'],
      ['Huile d\'olive', 1, 'c. à s.'], ['Citron', 0.5, 'pièce'], ['Herbes de Provence', 1, 'c. à c.'],
      ['Riz basmati (cru)', 120]
    ],
    steps: [
      'Préchauffe le four à 200 °C.',
      'Mets la courgette en rondelles, les tomates, l\'huile et les herbes dans un plat. Enfourne 10 min.',
      'Ajoute le saumon et la feta émiettée, puis poursuis 15 min.',
      'Fais cuire le riz pendant ce temps.',
      'Arrose de jus de citron et sers.'
    ]
  },
  {
    name: 'Pâtes au saumon', alias: ['Pâtes saumon', 'Pâtes saumon fumé', 'Tagliatelles saumon'], portions: 2,
    items: [
      ['Pâtes sèches', 180], ['Saumon fumé', 4, 'tranche'], ['Crème liquide légère 15%', 1, 'brique'],
      ['Échalote', 1, 'pièce'], ['Citron', 0.5, 'pièce'], ['Huile d\'olive', 1, 'c. à c.']
    ],
    steps: [
      'Fais cuire les pâtes al dente.',
      'Fais revenir l\'échalote dans l\'huile, puis ajoute la crème et laisse réduire 3 min.',
      'Ajoute le jus de citron et les pâtes égouttées.',
      'Hors du feu, ajoute le saumon en lanières. Poivre ; le saumon est déjà salé.'
    ]
  },
  {
    name: 'Pâtes pesto poulet', alias: ['Pâtes poulet pesto', 'Pâtes au pesto et poulet'], portions: 2,
    items: [
      ['Pâtes sèches', 160], ['Filet de poulet', 2, 'filet'], ['Pesto', 3, 'c. à s.'],
      ['Tomate cerise', 150], ['Huile d\'olive', 1, 'c. à c.'], ['Parmesan râpé', 2, 'c. à s.']
    ],
    steps: [
      'Fais cuire les pâtes al dente et garde un peu d\'eau de cuisson.',
      'Fais dorer le poulet en morceaux dans l\'huile, 8 à 10 min, jusqu\'à ce qu\'il soit cuit à cœur.',
      'Ajoute les tomates coupées en deux, 2 min.',
      'Hors du feu, ajoute les pâtes, le pesto et un peu d\'eau de cuisson. Termine par le parmesan.'
    ]
  },
  {
    name: 'Pâtes aux crevettes', alias: ['Pâtes crevettes', 'Spaghetti crevettes', 'Linguine crevettes'], portions: 2,
    items: [
      ['Pâtes sèches', 180], ['Crevettes décortiquées', 250], ['Ail', 2, 'gousse'], ['Tomate cerise', 200],
      ['Vin blanc sec', 0.5, 'verre'], ['Crème fraîche épaisse 30%', 2, 'c. à s.'],
      ['Huile d\'olive', 1, 'c. à s.'], ['Persil', 0.25, 'botte']
    ],
    steps: [
      'Fais cuire les pâtes al dente.',
      'Fais revenir les crevettes et l\'ail dans l\'huile, 3 min, jusqu\'à ce qu\'elles soient roses. Réserve-les.',
      'Ajoute les tomates et le vin blanc, laisse réduire 5 min, puis ajoute la crème.',
      'Remets les crevettes et les pâtes, mélange et parsème de persil. Sale et poivre.'
    ]
  },
  {
    name: 'Escalopes panées', alias: ['Escalope milanaise', 'Escalopes milanaises', 'Poulet pané', 'Escalopes de dinde panées'], portions: 2,
    items: [
      ['Escalope de dinde', 2, 'escalope'], ['Œuf', 1, 'pièce'], ['Farine de blé T55', 2, 'c. à s.'],
      ['Chapelure', 50], ['Parmesan râpé', 2, 'c. à s.'], ['Huile d\'olive', 2, 'c. à s.'],
      ['Citron', 0.5, 'pièce'], ['Pâtes sèches', 120], ['Salade verte', 1, 'sachet']
    ],
    steps: [
      'Aplatis les escalopes, sale et poivre.',
      'Mélange la chapelure et le parmesan.',
      'Passe les escalopes dans la farine, l\'œuf battu, puis la chapelure.',
      'Fais-les dorer dans l\'huile, 4 à 5 min par face, jusqu\'à ce qu\'elles soient cuites à cœur.',
      'Sers avec le citron, les pâtes cuites et la salade.'
    ]
  },
  {
    name: 'Salade César', alias: ['Salade ceasar', 'Salade caesar', 'César', 'Salade César poulet'], portions: 2,
    items: [
      ['Filet de poulet', 2, 'filet'], ['Salade verte', 1.5, 'sachet'], ['Pain de campagne', 2, 'tranche'],
      ['Parmesan râpé', 30], ['Œuf', 2, 'pièce'], ['Yaourt grec', 100], ['Anchois à l\'huile', 3, 'filet'],
      ['Moutarde', 1, 'c. à c.'], ['Citron', 0.5, 'pièce'], ['Ail', 0.5, 'gousse'], ['Huile d\'olive', 2, 'c. à s.']
    ],
    steps: [
      'Fais cuire les œufs 10 min dans l\'eau bouillante, puis écale-les.',
      'Fais dorer le poulet avec un peu d\'huile, 6 min par face, jusqu\'à ce qu\'il soit cuit à cœur, puis tranche-le.',
      'Coupe le pain en dés, ajoute un filet d\'huile et fais-le dorer à la poêle.',
      'Mixe le yaourt, les anchois, la moutarde, l\'ail, le jus de citron, le reste d\'huile et la moitié du parmesan.',
      'Mélange la salade et la sauce, puis ajoute le poulet, les œufs, les croûtons et le reste de parmesan.'
    ]
  },
  {
    name: 'Pommes de terre écrasées airfryer', alias: ['Pdt écrasées airfryer', 'Pdt écrasées', 'Pommes de terre écrasées', 'Smashed potatoes'], portions: 2,
    items: [
      ['Pomme de terre grenaille', 600], ['Huile d\'olive', 2, 'c. à s.'], ['Ail', 2, 'gousse'],
      ['Parmesan râpé', 3, 'c. à s.'], ['Paprika', 1, 'c. à c.'], ['Persil', 0.25, 'botte']
    ],
    steps: [
      'Fais cuire les pommes de terre avec la peau dans l\'eau salée, 20 min. Égoutte et laisse sécher 5 min.',
      'Écrase chaque pomme de terre avec le fond d\'un verre.',
      'Mélange l\'huile, l\'ail haché et le paprika, puis badigeonne-les. Sale et poivre.',
      'Fais cuire 15 à 18 min à 200 °C dans l\'airfryer, en une seule couche.',
      'Ajoute le parmesan 3 min avant la fin, puis le persil au moment de servir.'
    ]
  },
  {
    name: 'Riz cantonais', alias: ['Riz sauté cantonais'], portions: 2,
    items: [
      ['Riz basmati (cru)', 150], ['Œuf', 3, 'pièce'], ['Jambon blanc', 3, 'tranche'],
      ['Petits pois surgelés', 120], ['Oignon nouveau', 2, 'pièce'], ['Sauce soja', 2, 'c. à s.'],
      ['Huile de sésame', 1, 'c. à s.']
    ],
    steps: [
      'Fais cuire le riz, étale-le pour le refroidir vite et mets-le au réfrigérateur.',
      'Fais cuire les petits pois 5 min dans l\'eau bouillante.',
      'Fais cuire les œufs battus en omelette, puis coupe-la en lanières.',
      'Fais sauter l\'oignon nouveau et le jambon en dés dans l\'huile, 3 min.',
      'Ajoute le riz et les petits pois, fais sauter 5 min à feu vif.',
      'Ajoute la sauce soja et l\'omelette, mélange et sers.'
    ]
  }
];
