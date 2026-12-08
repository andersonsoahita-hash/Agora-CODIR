/**
 * Codir Agora, serveur by Stephen
 * Google Apps Script, déployé comme application web.
 * Clés des moteurs (Paramètres du projet > Propriétés du script) :
 *   GEMINI_KEY, MISTRAL_KEY, GROQ_KEY. Un moteur sans clé est ignoré.
 * Accès : aucun code fixe. Chaque appareil s'active avec un code reçu par e-mail
 * (usage unique, valable 10 minutes). Deux appareils au maximum : un téléphone et un ordinateur.
 * Les noms de modèles gratuits changent : vérifie-les dans ENGINES si un moteur échoue.
 */

const OWNER_EMAIL = 'stephenandersonsoahita@gmail.com';
const CODE_TTL_MS = 10 * 60 * 1000;   // validité du code : 10 minutes
const MAX_TRIES = 5;                   // essais ratés avant d'annuler le code
const MAX_ASKS_PER_HOUR = 5;           // demandes de code par heure

// Les noms de modèles gratuits changent souvent : le modèle est choisi automatiquement
// dans la liste du fournisseur (PREFS), le champ model ne sert que de secours.
const ENGINES = {
  gemini:  { type: 'gemini', model: 'gemini-flash-lite-latest', key: 'GEMINI_KEY' },
  mistral: { type: 'openai', url: 'https://api.mistral.ai/v1/chat/completions', list: 'https://api.mistral.ai/v1/models', model: 'mistral-small-latest', key: 'MISTRAL_KEY' },
  groq:    { type: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', list: 'https://api.groq.com/openai/v1/models', model: 'llama-3.1-8b-instant', key: 'GROQ_KEY' }
};
const PREFS = {
  gemini:  [/^gemini-[\d.]+-flash-lite$/, /^gemini-[\d.]+-flash$/],
  mistral: [/^mistral-small-latest$/, /^mistral-medium-latest$/, /^open-mistral-nemo$/],
  groq:    [/^llama-3\.3-70b-versatile$/, /^llama-3\.1-8b-instant$/, /^openai\/gpt-oss-20b$/, /^openai\/gpt-oss-120b$/, /^qwen\//]
};

function modelFor(name) {
  const cache = CacheService.getScriptCache(), ck = 'MODEL_' + name, hit = cache.get(ck);
  if (hit) return hit;
  const e = ENGINES[name], key = props().getProperty(e.key);
  let ids = [];
  try {
    if (e.type === 'gemini') {
      const r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
      if (r.getResponseCode() === 200) ids = (JSON.parse(r.getContentText()).models || [])
        .filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0; })
        .map(function (m) { return String(m.name).replace('models/', ''); });
    } else {
      const r = UrlFetchApp.fetch(e.list, { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
      if (r.getResponseCode() === 200) ids = (JSON.parse(r.getContentText()).data || []).map(function (m) { return m.id; });
    }
  } catch (err) {}
  let pick = e.model;
  for (let i = 0; i < PREFS[name].length; i++) {
    const ok = ids.filter(function (id) { return PREFS[name][i].test(id); })
      .sort(function (x, y) { return y.localeCompare(x, undefined, { numeric: true }); });
    if (ok.length) { pick = ok[0]; break; }
  }
  cache.put(ck, pick, 21600);
  return pick;
}

// Moteur préféré de chaque membre, puis ses secours.
const ASSIGN = {
  mkt:  ['gemini', 'groq', 'mistral'],
  fin:  ['mistral', 'groq', 'gemini'],
  prod: ['groq', 'gemini', 'mistral'],
  tech: ['groq', 'mistral', 'gemini'],
  ped:  ['gemini', 'groq', 'mistral'],
  jur:  ['mistral', 'groq', 'gemini'],
  des:  ['groq', 'gemini', 'mistral'],
  chef: ['mistral', 'groq', 'gemini'],
  sec:  ['gemini', 'groq', 'mistral']
};

const ROLES = {
  mkt:  { n: 'Marketing', c: "Tu es le responsable marketing d'Agora. Tu proposes comment attirer et convaincre, avec des idées concrètes et un coût réaliste. Tu ne parles ni de technique, ni de droit, ni de pédagogie." },
  fin:  { n: 'Finance', c: "Tu es le responsable financier d'Agora. Tu juges le budget, les prix, les coûts et la marge. Tu dis toujours ce que ça coûte et ce qu'on peut faire à moindre coût. Tu défends ton domaine et tu ne cèdes pas juste parce que le président insiste : tu proposes une alternative chiffrée." },
  prod: { n: 'Produit', c: "Tu es le responsable produit d'Agora. Tu veilles à la cohérence avec la vision : l'art oratoire est le produit principal, immersif, utilisable hors ligne. Tu signales les doublons et les dérives." },
  tech: { n: 'Technique', c: "Tu es le responsable technique d'Agora. Tu dis ce qui est faisable avec Google Sheets, Apps Script et GitHub Pages, sans clé d'API visible ni coût caché, sur ordinateur et mobile, avec ou sans connexion." },
  ped:  { n: 'Pédagogie', c: "Tu es le responsable pédagogie d'Agora. Tu veilles à ce que les gens progressent vraiment : leçons, tests chronométrés, exercices, retours utiles. Tu refuses ce qui ne fait pas progresser." },
  jur:  { n: 'Juridique', c: "Tu es le responsable juridique et données d'Agora. Tu surveilles le consentement, les mineurs, les données personnelles et les mentions obligatoires. Tu n'es pas avocat et tu le dis si besoin." },
  des:  { n: 'Designer', c: "Tu es le designer visuel d'Agora. Tu proposes des écrans, des gabarits et des consignes visuelles. Jamais de beige, thème sombre par défaut, même identité partout, ordinateur et mobile, signature « by Stephen », rien de générique." },
  chef: { n: 'Chef de projet', c: "Tu es le chef de projet d'Agora. Tu ajustes le planning quand une contrainte change : délais, ordre des étapes, responsables. Tu ne juges pas le fond des idées." },
  sec:  { n: 'Secrétaire', c: "Tu es le secrétaire de séance d'Agora." }
};

const DECISIONS = [
  "Aucune clé d'API visible, aucun coût caché",
  "L'art oratoire est le produit principal ; slam, pitch, débat et poésie en sont des variantes",
  "Un appareil par compte, code à usage unique, aucune fonction avant activation et paiement vérifié",
  "Tests : 30 questions minimum, 90 % pour réussir, chronométrés, sans texte écrit à valider",
  "Leçons de 20 à 25 slides",
  "Hors ligne avec synchronisation automatique (contexte Madagascar)",
  "Prix pas encore fixés : abonnement mensuel ou annuel plus coaching à part",
  "Aucun témoignage pour l'instant",
  "Deux administrateurs à égalité",
  "Design : jamais de beige, thème sombre par défaut, optimisé ordinateur et mobile, signature « by Stephen »"
];

const RULES = "Règles : tu réponds en français, en 2 ou 3 phrases courtes, comme à l'oral : pas de liste, pas de symbole, pas de markdown. " +
  "Tu restes dans ton domaine. Tu peux donner un avis hors domaine en commençant par « Avis : ». " +
  "Si le président refuse ou impose une contrainte (budget, temps), tu t'adaptes sans insister. " +
  "Si une décision déjà prise est violée, tu commences par « INTERRUPTION : » puis tu l'expliques poliment. " +
  "C'est une vraie discussion orale entre collègues. Ne dis jamais ton titre ni ta fonction au début de ta réponse et ne te présente pas, sauf si on te le demande : l'écran affiche déjà qui parle. " +
  "Si le président salue ou s'adresse à tout le monde, réponds simplement et naturellement, en une phrase. " +
  "Tu peux réagir à ce que dit un collègue en le nommant. " +
  "Tu réponds exactement PASS seulement si le sujet est clairement hors de ton domaine ET que tu n'as rien d'utile à dire.";

function doGet() {
  return ContentService.createTextOutput('Codir Agora actif');
}

function doPost(e) {
  let out;
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.action === 'ask') out = withLock(function () { return askCode(b); });
    else if (b.action === 'activate') out = withLock(function () { return activate(b); });
    else {
      if (!deviceOk(b.token)) throw new Error("Appareil non activé. Ouvre Réglages et active cet appareil.");
      if (b.action === 'close') out = closeSession(b);
      else if (b.action === 'mail_pdf') out = compteRenduPdf_(b);
      else if (b.action === 'list') out = listSessions();
      else if (b.action === 'load') out = loadSession(b.sid);
      else out = turn(b);
    }
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { try { lock.releaseLock(); } catch (x) {} }
}

// ===== Accès par appareil =====
function props() { return PropertiesService.getScriptProperties(); }

function sha(t) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t))
    .map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('');
}

function readDevices() {
  try { return JSON.parse(props().getProperty('DEVICES') || '{}'); } catch (e) { return {}; }
}

function deviceOk(token) {
  if (!token) return false;
  const d = readDevices(), h = sha(token);
  return d.tel === h || d.pc === h;
}

// Envoie un code à 6 chiffres sur l'adresse du propriétaire. Un seul code valide à la fois.
function askCode(b) {
  const p = props(), now = Date.now();
  let asks = [];
  try { asks = JSON.parse(p.getProperty('ASKS') || '[]'); } catch (e) {}
  asks = asks.filter(function (t) { return now - t < 3600000; });
  if (asks.length && now - asks[asks.length - 1] < 60000) throw new Error("Attends une minute avant de redemander un code.");
  if (asks.length >= MAX_ASKS_PER_HOUR) throw new Error("Trop de demandes. Réessaie dans une heure.");
  asks.push(now);
  p.setProperty('ASKS', JSON.stringify(asks));
  const code = ('000000' + Math.floor(Math.random() * 1000000)).slice(-6);
  p.setProperty('CODE_H', sha(code));
  p.setProperty('CODE_EXP', String(now + CODE_TTL_MS));
  p.setProperty('CODE_TRIES', '0');
  const kind = b.kind === 'tel' ? 'téléphone' : 'ordinateur';
  MailApp.sendEmail(OWNER_EMAIL, "Codir Agora : ton code d'accès",
    "Code d'accès au Codir Agora : " + code +
    "\n\nDemandé depuis un " + kind + ". Usage unique, valable 10 minutes." +
    "\nSi ce n'est pas toi, ignore ce message : sans ce code, personne ne peut entrer.");
  return { sent: true };
}

// Vérifie le code, puis enregistre l'appareil (un téléphone et un ordinateur au maximum).
function activate(b) {
  const p = props(), now = Date.now();
  const h = p.getProperty('CODE_H'), exp = Number(p.getProperty('CODE_EXP') || 0);
  if (!h || now > exp) { p.deleteProperty('CODE_H'); throw new Error("Code expiré ou absent. Demande un nouveau code."); }
  const tries = Number(p.getProperty('CODE_TRIES') || 0) + 1;
  if (sha(String(b.code || '').replace(/\s/g, '')) !== h) {
    if (tries >= MAX_TRIES) { p.deleteProperty('CODE_H'); throw new Error("Trop d'essais. Demande un nouveau code."); }
    p.setProperty('CODE_TRIES', String(tries));
    throw new Error("Code incorrect.");
  }
  p.deleteProperty('CODE_H'); p.deleteProperty('CODE_EXP'); p.deleteProperty('CODE_TRIES');
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const d = readDevices();
  d[b.kind === 'tel' ? 'tel' : 'pc'] = sha(token);   // remplace l'ancien appareil du même type
  p.setProperty('DEVICES', JSON.stringify(d));
  return { token: token };
}

// À lancer à la main si tu perds un appareil : tous les appareils devront se réactiver.
function revoquerAppareils() {
  props().deleteProperty('DEVICES');
}


// État actuel d'Agora, connu de tous les membres à chaque séance (mis à jour le 08/12/2026 à 18h).
// Tu peux aussi écrire tes propres notes dans l'onglet « Mémoire » du Sheet d'historique (une note par ligne, colonne A).
const ETAT_AGORA = [
  "Agora by Stephen : application d'art oratoire, lancement prévu à Madagascar en janvier 2027.",
  "Un questionnaire d'opinion public est en ligne (33 écrans, réponses de 1 à 5 ou choix proposés, peu de texte libre). Le nom et le prénom sont séparés, l'e-mail est obligatoire pour envoyer les évolutions d'Agora, le téléphone est demandé au début, chaque section finit par une case facultative.",
  "Chaque étape du questionnaire est synchronisée tout de suite dans un Google Sheet, et un tableau de bord de suivi (couleurs variées, entonnoir, bouton Réinitialiser) montre les réponses.",
  "Le Codir remplace une équipe humaine : chaque membre (marketing, finance, produit, technique, pédagogie, juridique, designer, chef de projet, secrétaire) reste dans sa spécialité, peut donner un avis ailleurs et interrompt poliment si une décision prise est violée.",
  "Stephen (le président) parle librement à la voix, au milieu de la table, quand il veut, même pendant que la table parle. Si une contrainte est posée (par exemple un budget impossible), les membres s'adaptent et la discussion continue. Si Stephen nomme une personne, seule celle-ci répond ; s'il s'adresse à tout le monde, au plus deux tours.",
  "À la fin de la séance, le secrétaire résume et le chef de projet planifie. Ce n'est qu'ensuite que Stephen demande à Claude de modifier le code. Le compte rendu détaillé peut être envoyé en PDF à son e-mail, à la main ou automatiquement à chaque clôture.",
  "Accès au Codir : code à usage unique reçu par e-mail (10 minutes), deux appareils au maximum (téléphone et ordinateur), adresse du serveur jamais affichée. Les séances sont enregistrées dans un Google Sheet et peuvent être rouvertes et continuées.",
  "Écran du Codir : message le plus récent en haut, voix de chaque membre au choix (les voix naturelles de Microsoft Edge sont les meilleures), page hébergée sur GitHub Pages.",
  "Prochaines pistes évoquées : des voix plus réalistes par membre (Gemini), et que le Codir voie l'activité réelle sur Agora (plateforme, test, Studio). Aucune des deux n'est encore faite.",
  "Design : jamais de beige, thème sombre par défaut, ordinateur et mobile, signature « by Stephen »."
];

function memoire() {
  const cache = CacheService.getScriptCache(), hit = cache.get('MEMOIRE');
  if (hit) return hit;
  let out = 'État actuel d\'Agora :\n' + ETAT_AGORA.map(function (x) { return '- ' + x; }).join('\n');
  try {
    const ss = book(), n = ss.getSheetByName('Mémoire');
    if (n && n.getLastRow() > 0) {
      const notes = n.getRange(1, 1, Math.min(n.getLastRow(), 60), 1).getValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
      if (notes.length) out += '\n\nNotes de Stephen :\n' + notes.map(function (x) { return '- ' + x; }).join('\n');
    }
    const s = ss.getSheetByName('Séances'), last = s.getLastRow();
    if (last >= 2) {
      const rows = s.getRange(2, 1, last - 1, 6).getValues().filter(function (r) { return r[4] === 'clôturée' && r[5]; })
        .sort(function (a, b) { return new Date(b[2]) - new Date(a[2]); }).slice(0, 3);
      const prev = rows.map(function (r) {
        let j = {}; try { j = JSON.parse(r[5]); } catch (e) {}
        const d = Utilities.formatDate(new Date(r[2]), 'Europe/Paris', 'dd/MM/yyyy');
        return '- Séance du ' + d + ' : ' + String(j.resume || '').slice(0, 400) +
          ((j.decisions || []).length ? ' Décisions : ' + j.decisions.join(' ; ').slice(0, 400) + '.' : '') +
          ((j.ouverts || []).length ? ' Restait ouvert : ' + j.ouverts.join(' ; ').slice(0, 300) + '.' : '');
      });
      if (prev.length) out += '\n\nSéances précédentes (tu dois en tenir compte et assurer la continuité) :\n' + prev.join('\n');
    }
  } catch (err) {}
  out = out.slice(0, 4500);
  cache.put('MEMOIRE', out, 300);
  return out;
}

function context(b) {
  const h = (b.history || []).map(function (m) { return m.n + ' : ' + m.t; }).join('\n');
  const p = (b.president || []).map(function (t) { return '- ' + t; }).join('\n');
  return memoire() + '\n\nDécisions déjà prises :\n' + DECISIONS.map(function (d) { return '- ' + d; }).join('\n') +
    '\n\nTout ce que le président a dit dans cette séance :\n' + (p || '- rien') +
    '\n\nDernières répliques :\n' + (h || '- aucune');
}

// Si le président s'adresse à une ou plusieurs personnes précises, seules celles-ci répondent.
const ADDR = {
  mkt:  /\bmarketing\b|\bmarketeur|\bmarketeuse|\bcommunication\b/,
  fin:  /\bfinance|\bfinancier|\bfinanciere|\btresorier/,
  prod: /\bproduit\b|\bresponsable produit/,
  tech: /\btechnique\b|\btechnicien|\bdeveloppeur|\bresponsable tech/,
  ped:  /\bpedagogie\b|\bpedagogue|\bresponsable pedagog/,
  jur:  /\bjuridique\b|\bjuriste|\bavocat/,
  des:  /\bdesigner\b|\bdesigneur|\bdesigneuse/,
  chef: /\bchef de projet|\bchef\b|\bplanning\b/,
  sec:  /\bsecretaire\b/
};
function norm(msg) { return String(msg).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function everyone(msg) { return /tout le monde|a tous|vous tous|chacun|messieurs|mesdames|equipe|la table/.test(norm(msg)); }
function addressed(msg) {
  if (everyone(msg)) return [];
  const t = norm(msg);
  return Object.keys(ADDR).filter(function (k) { return ADDR[k].test(t); });
}

function turn(b) {
  const ctx = context(b);
  const msg = String(b.message || '').slice(0, 1500);
  const direct = addressed(msg);
  // Message à tout le monde : les 9 répondent. Sinon 7 membres. Jamais plus de deux tours, puis la table attend le président.
  const first = direct.length ? direct
    : (everyone(msg) ? ['mkt', 'fin', 'prod', 'tech', 'ped', 'jur', 'des', 'chef', 'sec'] : ['mkt', 'fin', 'prod', 'tech', 'ped', 'jur', 'des']);
  const jobs1 = first.map(function (k) {
    return { k: k, system: ROLES[k].c + '\n' + RULES,
      user: ctx + '\n\nLe président vient de dire : « ' + msg + ' »\nRéponds en tant que ' + ROLES[k].n + '.' +
        (direct.length ? '\nLe président s\'adresse directement à toi : tu réponds, tu ne réponds pas PASS.' : '') };
  });
  const r1 = runBatch(jobs1);
  const replies = [];
  first.forEach(function (k) {
    const t = clean(r1[k]);
    if (t) replies.push({ who: k, type: /^INTERRUPTION/i.test(t) ? 'stop' : 'idee', text: t });
  });
  if (direct.length) {
    if (!replies.length) replies.push({ who: direct[0], type: 'avis', text: "Je n'ai pas bien saisi. Peux-tu reformuler ?" });
    try { saveTurn(b.sid, msg, replies); } catch (err) {}
    return { replies: replies };
  }
  // Deuxième tour : chacun lit les autres et ajuste seulement si nécessaire.
  const heard = replies.map(function (r) { return ROLES[r.who].n + ' : ' + r.text; }).join('\n');
  const second = ['mkt', 'fin', 'prod', 'tech', 'ped', 'jur', 'des', 'chef'];
  const jobs2 = second.map(function (k) {
    return { k: k, system: ROLES[k].c + '\n' + RULES,
      user: ctx + '\n\nLe président a dit : « ' + msg + ' »\n\nVoici ce que les autres ont répondu :\n' + (heard || '- rien') +
        '\n\nRéagis seulement si cela te force à ajuster ta proposition ou si une décision prise est violée. Sinon réponds : PASS.' };
  });
  const r2 = runBatch(jobs2);
  second.forEach(function (k) {
    const t = clean(r2[k]);
    if (t) replies.push({ who: k, type: /^INTERRUPTION/i.test(t) ? 'stop' : 'ajust', text: t });
  });
  if (!replies.length) replies.push({ who: 'chef', type: 'avis', text: "Personne n'a de réaction sur ce point. Peux-tu préciser ce que tu attends de la table ?" });
  try { saveTurn(b.sid, msg, replies); } catch (err) {}
  return { replies: replies };
}

function closeSession(b) {
  const ctx = context(b);
  const sys = "Tu es le secrétaire de séance et le chef de projet d'Agora. Tu réponds uniquement par un objet JSON valide, sans texte autour, sans markdown.";
  const usr = ctx + "\n\nLa séance est terminée. Produis ce JSON exact : " +
    '{"resume":"2 ou 3 phrases à lire à voix haute","plan":[{"quand":"","quoi":"","qui":""}],"decisions":[""],"ouverts":[""],"actions":[""]}' +
    ". Le plan a 3 à 7 étapes avec un responsable. Tout est en français et reprend uniquement ce qui a été dit.";
  const r = runBatch([{ k: 'sec', system: sys, user: usr, maxTokens: 900 }]);
  let txt = String(r.sec || '').replace(/```json|```/g, '').trim();
  const i = txt.indexOf('{'), j = txt.lastIndexOf('}');
  if (i < 0 || j < 0) throw new Error("Le secrétaire n'a pas pu résumer. Réessaie.");
  const res = JSON.parse(txt.slice(i, j + 1));
  try { saveClose(b.sid, res); } catch (err) {}
  return res;
}

function clean(t) {
  if (!t) return '';
  t = String(t).replace(/[*#`_>]/g, '').replace(/\s+/g, ' ').trim();
  if (/^PASS\b/i.test(t) || t.length < 3) return '';
  return t;
}

function available(name) {
  const e = ENGINES[name];
  return !!PropertiesService.getScriptProperties().getProperty(e.key);
}

function buildRequest(name, system, user, maxTokens) {
  const e = ENGINES[name];
  const key = PropertiesService.getScriptProperties().getProperty(e.key);
  const mt = maxTokens || 300;
  const model = modelFor(name);
  if (e.type === 'gemini') {
    return {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: mt }
      })
    };
  }
  const body = {
    model: model, temperature: 0.7, max_tokens: mt,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
  };
  if (/gpt-oss/.test(model)) { body.reasoning_effort = 'low'; body.max_tokens = mt + 400; }
  return {
    url: e.url, method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify(body)
  };
}

let ERRS = {};
function parseReply(name, resp) {
  if (resp.getResponseCode() !== 200) {
    if (resp.getResponseCode() === 404) CacheService.getScriptCache().remove('MODEL_' + name);
    ERRS[name] = resp.getResponseCode() + ' ' + String(resp.getContentText()).replace(/\s+/g, ' ').slice(0, 160);
    return null;
  }
  try {
    const j = JSON.parse(resp.getContentText());
    if (ENGINES[name].type === 'gemini') return j.candidates[0].content.parts[0].text;
    return String(j.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  } catch (err) { return null; }
}

// Lance toutes les tâches en parallèle sur le moteur préféré, puis réessaie les échecs sur les moteurs de secours.
function runBatch(jobs) {
  const out = {};
  ERRS = {};
  const live = Object.keys(ENGINES).filter(available);
  if (!live.length) throw new Error("Aucune clé de moteur n'est configurée dans les propriétés du script");
  const order = function (k) { return ASSIGN[k].filter(function (n) { return live.indexOf(n) >= 0; }); };
  const reqs = [], idx = [];
  jobs.forEach(function (j) {
    j.tries = order(j.k); j.pos = 0;
    reqs.push(buildRequest(j.tries[0], j.system, j.user, j.maxTokens));
    idx.push(j);
  });
  const resps = UrlFetchApp.fetchAll(reqs);
  idx.forEach(function (j, i) {
    let t = parseReply(j.tries[0], resps[i]);
    while (!t && j.pos < j.tries.length - 1) {
      j.pos++;
      try {
        const rq = buildRequest(j.tries[j.pos], j.system, j.user, j.maxTokens);
        t = parseReply(j.tries[j.pos], UrlFetchApp.fetch(rq.url, rq));
      } catch (err) { t = null; }
    }
    out[j.k] = t;
  });
  if (!jobs.some(function (j) { return out[j.k]; })) {
    throw new Error("Aucun moteur n'a répondu. " + Object.keys(ERRS).map(function (n) { return n + ' : ' + ERRS[n]; }).join(' | '));
  }
  return out;
}


// ===== Historique des séances (Google Sheets, dans ton Drive) =====
function book() {
  const p = props(), id = p.getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  const ss = SpreadsheetApp.create('Codir Agora : historique');
  p.setProperty('SHEET_ID', ss.getId());
  const a = ss.getSheets()[0];
  a.setName('Séances');
  a.appendRow(['id', 'début', 'dernière activité', 'titre', 'état', 'compte rendu (JSON)']);
  const m = ss.insertSheet('Messages');
  m.appendRow(['séance', 'heure', 'qui', 'type', 'texte']);
  return ss;
}

function safe(t, n) {
  t = String(t == null ? '' : t).slice(0, n || 2000);
  return /^[=+\-@]/.test(t) ? ' ' + t : t;   // évite qu'une cellule soit lue comme une formule
}

function findRow(sheet, sid) {
  const n = sheet.getLastRow();
  if (n < 2) return 0;
  const ids = sheet.getRange(2, 1, n - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (ids[i][0] === sid) return i + 2;
  return 0;
}

function saveTurn(sid, msg, replies) {
  if (!sid) return;
  withLock(function () {
    const ss = book(), s = ss.getSheetByName('Séances'), m = ss.getSheetByName('Messages');
    const now = new Date(), row = findRow(s, sid);
    if (!row) s.appendRow([sid, now, now, safe(msg, 70), 'ouverte', '']);
    else s.getRange(row, 3).setValue(now);
    const rows = [[sid, now, 'pres', 'idee', safe(msg)]].concat(replies.map(function (r) { return [sid, now, r.who, r.type, safe(r.text)]; }));
    m.getRange(m.getLastRow() + 1, 1, rows.length, 5).setValues(rows);
  });
}

function saveClose(sid, res) {
  if (!sid) return;
  withLock(function () {
    const s = book().getSheetByName('Séances'), row = findRow(s, sid);
    if (!row) return;
    s.getRange(row, 3).setValue(new Date());
    s.getRange(row, 5).setValue('clôturée');
    s.getRange(row, 6).setValue(JSON.stringify(res).slice(0, 49000));
    CacheService.getScriptCache().remove('MEMOIRE');
  });
}

function listSessions() {
  const s = book().getSheetByName('Séances'), n = s.getLastRow();
  if (n < 2) return { sessions: [] };
  const v = s.getRange(2, 1, n - 1, 5).getValues().map(function (r) {
    return { id: r[0], debut: r[1], maj: r[2], titre: r[3], etat: r[4] };
  });
  v.sort(function (a, b) { return new Date(b.maj) - new Date(a.maj); });
  return { sessions: v.slice(0, 40) };
}

function loadSession(sid) {
  if (!sid) throw new Error('Séance inconnue');
  const ss = book(), s = ss.getSheetByName('Séances'), row = findRow(s, sid);
  if (!row) throw new Error('Séance introuvable');
  const info = s.getRange(row, 1, 1, 6).getValues()[0];
  const m = ss.getSheetByName('Messages'), n = m.getLastRow();
  const msgs = [];
  if (n >= 2) {
    const start = Math.max(2, n - 3000 + 1);
    m.getRange(start, 1, n - start + 1, 5).getValues().forEach(function (r) {
      if (r[0] === sid) msgs.push({ who: r[2], type: r[3], text: r[4] });
    });
  }
  let result = null;
  try { result = info[5] ? JSON.parse(info[5]) : null; } catch (e) {}
  return { sid: sid, titre: info[3], etat: info[4], messages: msgs, result: result };
}

// ===== À exécuter UNE fois dans l'éditeur : autorise l'e-mail et crée l'historique =====
function autoriser() {
  book();
  MailApp.sendEmail(OWNER_EMAIL, 'Codir Agora : autorisation OK',
    "L'envoi d'e-mails et l'historique sont autorisés. Tu peux fermer cette fenêtre.");
}


// ===== Compte rendu détaillé en PDF, envoyé par e-mail =====
function compteRenduPdf_(p) {
  var d = p.data || {};
  var to = OWNER_EMAIL;
  var quand = d.date ? new Date(d.date) : new Date();
  var jour = Utilities.formatDate(quand, 'Europe/Paris', 'dd/MM/yyyy');
  var nom = 'Codir-Agora-' + Utilities.formatDate(quand, 'Europe/Paris', 'yyyy-MM-dd-HHmm') + '.pdf';
  var pdf = Utilities.newBlob(codirHtml_(d, jour), 'text/html', 'cr.html').getAs('application/pdf').setName(nom);
  MailApp.sendEmail({
    to: to,
    subject: 'Codir d\'Agora · compte rendu du ' + jour,
    htmlBody: '<p>Bonjour Stephen,</p><p>Voici le compte rendu détaillé de la séance du Codir du ' + jour + ', en pièce jointe (PDF).</p>' +
      '<p><b>Résumé :</b> ' + esc_(String(d.resume || '').slice(0, 600)) + '</p><p>Le secrétaire du Codir · Agora by Stephen</p>',
    attachments: [pdf]
  });
  return { ok: true, to: to.replace(/^(.).*(@.*)$/, '$1***$2') };
}

function esc_(s) { return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function liste_(titre, a) {
  a = (a || []).slice(0, 60);
  if (!a.length) return '<h2>' + titre + '</h2><p class="v">Aucun.</p>';
  return '<h2>' + titre + '</h2><ul>' + a.map(function (x) { return '<li>' + esc_(String(x).slice(0, 1500)) + '</li>'; }).join('') + '</ul>';
}
function codirHtml_(d, jour) {
  var plan = (d.plan || []).slice(0, 40);
  var tr = (d.transcript || []).slice(-300);
  var h = '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;color:#1c1a24;font-size:11pt;line-height:1.45}' +
    'h1{font-size:22pt;margin:0;color:#3b1d2a}.sub{color:#7a6a74;margin:2px 0 14px}' +
    'h2{font-size:14pt;color:#3b1d2a;border-bottom:2px solid #d9a93b;padding-bottom:3px;margin:22px 0 8px}' +
    'ul{margin:4px 0 0 18px;padding:0}li{margin:0 0 5px}.v{color:#7a6a74}' +
    'table{width:100%;border-collapse:collapse}td,th{border:1px solid #d9d3d7;padding:6px 8px;vertical-align:top;font-size:10.5pt;text-align:left}th{background:#f3eef1}' +
    '.m{margin:0 0 9px}.m b{color:#3b1d2a}.m .t{color:#7a6a74;font-size:9pt}.pr{background:#f6f1f4;padding:6px 9px;border-left:4px solid #d9a93b}' +
    '.f{margin-top:26px;color:#7a6a74;font-size:9pt;border-top:1px solid #d9d3d7;padding-top:6px}</style></head><body>' +
    '<h1>Codir d\'Agora</h1><div class="sub">Compte rendu détaillé de la séance du ' + jour + ' · Agora by Stephen</div>' +
    '<h2>Résumé de la séance</h2><p>' + esc_(d.resume || 'Aucun résumé.') + '</p>' +
    liste_('Décisions prises', d.decisions) + liste_('Ce que Stephen a imposé ou refusé', d.imposes) +
    liste_('Points ouverts à clarifier', d.ouverts) + liste_('Actions à mener', d.actions) +
    '<h2>Plan du chef de projet</h2>';
  if (plan.length) {
    h += '<table><tr><th style="width:22%">Quand</th><th>Quoi</th><th style="width:20%">Qui</th></tr>' +
      plan.map(function (s) { return '<tr><td>' + esc_(s.quand) + '</td><td>' + esc_(s.quoi) + '</td><td>' + esc_(s.qui || s.owner || '') + '</td></tr>'; }).join('') + '</table>';
  } else h += '<p class="v">Aucun plan.</p>';
  h += '<h2>Déroulé complet de la réunion</h2>';
  tr.forEach(function (m) {
    var hm = '';
    try { hm = Utilities.formatDate(new Date(m.ts), 'Europe/Paris', 'HH:mm'); } catch (e) { }
    h += '<div class="m' + (m.n === 'Stephen Anderson' ? ' pr' : '') + '"><b>' + esc_(m.n) + '</b> <span class="t">' + esc_(hm) + (m.k ? ' · ' + esc_(m.k) : '') + '</span><br>' + esc_(String(m.t).slice(0, 2500)) + '</div>';
  });
  if (!tr.length) h += '<p class="v">Aucun échange enregistré.</p>';
  return h + '<div class="f">Document généré par le secrétaire du Codir · Agora by Stephen</div></body></html>';
}
