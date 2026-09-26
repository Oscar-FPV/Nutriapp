/* Nutri — assistant IA (Claude).
   Deux usages :
   - ranger dans le bon rayon les articles tapés à la main dans la liste de courses ;
   - remplir une nouvelle recette (ingrédients, quantités, étapes) à partir de son nom.

   L'app n'a pas de serveur : l'appel part directement du navigateur vers l'API
   Anthropic, avec une clé API que l'utilisateur colle dans Réglages. La clé reste
   sur l'appareil (localStorage) et n'est jamais envoyée dans la synchro.
   Le SDK officiel n'est chargé qu'au premier usage, pour ne rien coûter hors ligne. */

const AI = (function () {
  'use strict';

  const CFG_KEY = 'nutri-ai-v1';
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@0.128.0/+esm';
  const MODEL = 'claude-opus-5';

  let cfg = loadCfg();
  let clientPromise = null;

  function loadCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (raw) return Object.assign({ apiKey: '' }, JSON.parse(raw));
    } catch (e) {}
    return { apiKey: '' };
  }

  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function setKey(key) {
    cfg.apiKey = String(key || '').trim();
    clientPromise = null;
    saveCfg();
  }

  function client() {
    if (!cfg.apiKey) return Promise.reject(new Error('Aucune clé API configurée (Réglages → Assistant IA).'));
    if (!clientPromise) {
      clientPromise = import(SDK_URL).then(mod => {
        const Anthropic = mod.default || mod.Anthropic;
        // Pas de serveur intermédiaire : la clé de l'utilisateur est utilisée depuis son propre appareil.
        return new Anthropic({ apiKey: cfg.apiKey, dangerouslyAllowBrowser: true });
      }).catch(err => {
        clientPromise = null;
        throw err;
      });
    }
    return clientPromise;
  }

  /* Un appel = une réponse JSON conforme au schéma fourni. */
  async function askJSON(opts) {
    const c = await client();
    let res;
    try {
      res = await c.beta.messages.create({
        model: MODEL,
        max_tokens: opts.maxTokens || 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: opts.system,
        messages: [{ role: 'user', content: opts.prompt }],
        output_config: {
          effort: opts.effort || 'medium',
          format: { type: 'json_schema', schema: opts.schema }
        }
      });
    } catch (err) {
      throw new Error(explain(err));
    }
    if (res.stop_reason === 'refusal') throw new Error('Demande refusée par le modèle.');
    if (res.stop_reason === 'max_tokens') throw new Error('Réponse trop longue, interrompue.');
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
    try { return JSON.parse(text); }
    catch (e) { throw new Error('Réponse illisible du modèle.'); }
  }

  function explain(err) {
    const s = err && err.status;
    if (s === 401) return 'Clé API invalide.';
    if (s === 403) return 'Clé API sans accès à ce modèle.';
    if (s === 429) return 'Trop de demandes, réessaie dans un instant.';
    if (s === 529 || s >= 500) return 'Service Anthropic indisponible, réessaie plus tard.';
    if (!s) return 'Pas de connexion au service IA.';
    return (err && err.message) || 'Erreur inconnue';
  }

  const catKeys = () => Store.CATEGORIES.map(c => c[0]);
  const catList = () => Store.CATEGORIES.map(c => '- ' + c[0] + ' : ' + c[1]).join('\n');

  /* ---------------- rayons de la liste de courses ---------------- */

  async function classify(labels) {
    const data = await askJSON({
      effort: 'low',
      maxTokens: 4000,
      system: 'Tu ranges des articles de courses dans les rayons d\'un supermarché français. ' +
        'Rayons possibles (clé : libellé) :\n' + catList() + '\n' +
        'Les produits non alimentaires (hygiène, entretien, maison…) vont dans « autre ».',
      prompt: 'Range chacun de ces articles, dans le même ordre :\n' +
        labels.map((l, i) => (i + 1) + '. ' + l).join('\n'),
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                cat: { type: 'string', enum: catKeys() }
              },
              required: ['label', 'cat'],
              additionalProperties: false
            }
          }
        },
        required: ['items'],
        additionalProperties: false
      }
    });
    return labels.map((l, i) => {
      const hit = (data.items || [])[i];
      return hit && catKeys().indexOf(hit.cat) >= 0 ? hit.cat : null;
    });
  }

  /* ---------------- remplissage d'une recette ---------------- */

  async function draftRecipe(name, portions) {
    const catalog = Store.ingredients()
      .map(i => i.id + ' | ' + i.name + ' | ' + i.unit +
        ((i.measures || []).length ? ' | ' + i.measures.map(m => m.label + '=' + m.g + i.unit).join(', ') : ''))
      .join('\n');

    return askJSON({
      effort: 'medium',
      system: 'Tu es un cuisinier et nutritionniste français. Tu écris des recettes familiales réalistes, ' +
        'en français, pour une app de suivi des macros.\n\n' +
        'Base d\'ingrédients existante (id | nom | unité de base | mesures pratiques) :\n' + catalog + '\n\n' +
        'Règles :\n' +
        '- Réutilise un ingrédient de la base dès qu\'il correspond : mets son id dans existing_id.\n' +
        '- Sinon existing_id = "" et décris le nouvel ingrédient : nom court, rayon, unité (g ou ml) ' +
        'et valeurs nutritionnelles pour 100 g ou 100 ml (kcal, protéines, glucides, lipides).\n' +
        '- qty est la quantité pour toute la recette. measure vaut "" si qty est en g/ml, ' +
        'ou le libellé exact d\'une mesure pratique de l\'ingrédient (ex. « pièce », « c. à s. »).\n' +
        '- Pour un nouvel ingrédient compté en mesure, measure_g donne le poids d\'une mesure ; sinon 0.\n' +
        '- Pour un ingrédient existant, les champs nutritionnels et measure_g sont ignorés : mets 0.\n' +
        '- Rayons possibles :\n' + catList() + '\n' +
        '- Étapes : phrases courtes et concrètes, sans numéro.',
      prompt: 'Recette : « ' + name + ' » pour ' + portions + ' portion' + (portions > 1 ? 's' : '') + '.',
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                existing_id: { type: 'string' },
                name: { type: 'string' },
                cat: { type: 'string', enum: catKeys() },
                unit: { type: 'string', enum: ['g', 'ml'] },
                kcal: { type: 'number' },
                prot: { type: 'number' },
                gluc: { type: 'number' },
                lip: { type: 'number' },
                qty: { type: 'number' },
                measure: { type: 'string' },
                measure_g: { type: 'number' }
              },
              required: ['existing_id', 'name', 'cat', 'unit', 'kcal', 'prot', 'gluc', 'lip', 'qty', 'measure', 'measure_g'],
              additionalProperties: false
            }
          },
          steps: { type: 'array', items: { type: 'string' } }
        },
        required: ['items', 'steps'],
        additionalProperties: false
      }
    });
  }

  return {
    get enabled() { return !!cfg.apiKey; },
    get keyHint() { return cfg.apiKey ? cfg.apiKey.slice(0, 10) + '…' + cfg.apiKey.slice(-4) : ''; },
    keyUrl: 'https://console.anthropic.com/settings/keys',
    setKey: setKey,
    classify: classify,
    draftRecipe: draftRecipe
  };
})();
