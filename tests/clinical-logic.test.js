// Teste la logique clinique telle qu'elle tourne réellement dans le fichier source :
// on charge le <script> de serein-tcc-act.html dans un sandbox vm (DOM stub, cf.
// pattern de l'app sœur), coupé juste avant boot() pour éviter tout effet de bord
// (Store.hydrate, plugins Capacitor...) puisque seules les déclarations pures nous
// intéressent ici. Couvre la « pratique du jour » (pickDailyPractice), le point où une
// régression silencieuse enverrait quelqu'un vers le mauvais exercice en pleine détresse,
// plus l'échelle d'humeur, « Mes exercices », le carnet et la boussole des valeurs.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'serein-tcc-act.html'), 'utf8');

const scriptStart = html.indexOf('<script>') + '<script>'.length;
const CUT_MARKER = "initTheme(); // peinture immédiate du thème depuis le miroir localStorage";
const cutAt = html.indexOf(CUT_MARKER, scriptStart);
assert.ok(cutAt > scriptStart, 'marqueur de coupure introuvable (boot() a peut-être bougé) - à mettre à jour si le fichier source a changé autour de boot()');
const src = html.slice(scriptStart, cutAt);

// ── Stub universel (même pattern que l'app sœur) : un Proxy callable/indexable
//    absorbe tout appel DOM sans rien casser, sans jamais exécuter de vrai rendu.
const noop = () => {};
const stub = new Proxy(function () {}, {
  get: (_t, p) => {
    if (p === Symbol.toPrimitive || p === 'valueOf' || p === 'toString') return () => '';
    if (p === Symbol.iterator) return function* () {};
    if (p === 'then') return undefined; // sinon `await stub` le traite comme un thenable qui ne résout jamais
    if (p === 'length') return 0;
    return stub;
  },
  apply: () => stub,
  construct: () => stub,
  set: () => true,
  has: () => true,
});

const storage = new Map();
const localStorageStub = {
  getItem: k => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: k => storage.delete(k),
  clear: () => storage.clear(),
};

const sandbox = {
  console,
  document: stub,
  navigator: stub,
  location: stub,
  history: stub,
  localStorage: localStorageStub,
  addEventListener: noop,
  removeEventListener: noop,
  matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }),
  setTimeout: () => 0,
  clearTimeout: noop,
  setInterval: () => 0,
  clearInterval: noop,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: noop,
  fetch: () => Promise.resolve(stub),
  alert: noop,
  confirm: () => true,
  Audio: stub,
  MediaMetadata: stub,
  AudioContext: stub,
  webkitAudioContext: stub,
  IntersectionObserver: stub,
  URL: stub,
  Blob: stub,
  FileReader: stub,
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;

const SHIM = `
;globalThis.__clinical = {
  moodLabel: moodLabel,
  moodAck: moodAck,
  moodHelpLine: moodHelpLine,
  worryPendingText: worryPendingText,
  positiveEmotionSuggestions: positiveEmotionSuggestions,
  buildRecapLines: buildRecapLines,
  AFFIRM_RIGHTS: AFFIRM_RIGHTS,
  affirmRightText: affirmRightText,
  greetingFor: greetingFor,
  practiceDoneLine: practiceDoneLine,
  moodColor: moodColor,
  moodFromLegacyIntensity: moodFromLegacyIntensity,
  pickDailyPractice: pickDailyPractice,
  planCheckinDue: planCheckinDue,
  microStepReply: microStepReply,
  rankSmallSteps: rankSmallSteps,
  worryTimeAdvice: worryTimeAdvice,
  worrySessionSummary: worrySessionSummary,
  planCheckinMessage: planCheckinMessage,
  EXERCISES: EXERCISES,
  ACTIVE_KINDS: ACTIVE_KINDS,
  ACTIVE_EXERCISES: ACTIVE_EXERCISES,
  isActiveKind: isActiveKind,
  dueSmallStep: dueSmallStep,
  PRACTICE_KINDS: PRACTICE_KINDS,
  splitExercises: splitExercises,
  defiVisible: defiVisible,
  carnetSections: carnetSections,
  defiOptions: defiOptions,
  quizData: quizData,
  schemaLabels: schemaLabels,
  schemas: schemas,
  schemaExamples: schemaExamples,
  rerateVerdict: rerateVerdict,
  moodInsight: moodInsight,
  screenMap: screenMap,
  navMap: navMap,
  VALUES_DOMAINS: VALUES_DOMAINS,
  VALUES_FEEDBACK: VALUES_FEEDBACK,
  getValuesProfile: getValuesProfile,
  valuesFeedbackFor: valuesFeedbackFor,
  pickFocusDomain: pickFocusDomain,
  copingPresets: copingPresets,
  anchorPhrases: anchorPhrases,
};`;

vm.createContext(sandbox);
vm.runInContext(src + '\n' + SHIM, sandbox, { filename: 'serein-tcc-act.html' });

const C = sandbox.__clinical;

// ── Humeur du jour (0-10, haut = bien) ──

test('moodLabel couvre 0-10 et ne déduit jamais une émotion (que des niveaux)', () => {
  const allowed = ['Très difficile', 'Difficile', 'Plutôt bas', 'Mitigé', 'Plutôt bien', 'Bien'];
  for (let v = 0; v <= 10; v++) assert.ok(allowed.includes(C.moodLabel(v)), `${v} -> "${C.moodLabel(v)}"`);
  assert.strictEqual(C.moodLabel(5), 'Mitigé');
  for (let v = 0; v <= 10; v++) assert.match(C.moodColor(v), /^#[0-9a-f]{6}$/i);
});

test('moodAck accuse réception sans conseil, sans émotion déduite, sans culpabilité', () => {
  for (let v = 0; v <= 10; v++) {
    const msg = C.moodAck(v);
    assert.match(msg, /^C'est noté\. /, `${v} -> "${msg}"`);
    assert.doesNotMatch(msg, /bravo|tu devrais|il faut|essaie|triste|stress|anxi|déprim/i, `${v} -> "${msg}"`);
  }
  assert.strictEqual(C.moodAck(3), C.moodAck(0));
  // À 0 ou 1 seulement, une ligne discrète vers le SOS et le 3114 (jamais une alerte).
  for (const v of [0, 1]) assert.match(C.moodHelpLine(v), /SOS.*3114/);
  for (let v = 2; v <= 10; v++) assert.strictEqual(C.moodHelpLine(v), '');
  assert.notStrictEqual(C.moodAck(3), C.moodAck(4));
  assert.notStrictEqual(C.moodAck(6), C.moodAck(7));
});

test('practiceDoneLine reconnaît le geste, jamais un résultat (ni mieux-être, ni anxiété qui baisse)', () => {
  for (const ex of C.PRACTICE_KINDS) {
    const line = C.practiceDoneLine(ex.kind);
    assert.strictEqual(typeof line, 'string');
    assert.doesNotMatch(line, /mieux|soulag|anxiété|peur|baiss|diminu|réussi|guéri/i, `${ex.kind} -> "${line}"`);
  }
  assert.ok(C.practiceDoneLine('exposition'), "l'exposition a sa phrase de fin");
  assert.ok(C.practiceDoneLine('journal'), 'le journal a sa phrase de fin');
  assert.strictEqual(C.practiceDoneLine('inconnu'), '');
});

test('greetingFor : bonjour le jour, bonsoir dès 18 h et la nuit', () => {
  assert.strictEqual(C.greetingFor(5), 'Bonjour');
  assert.strictEqual(C.greetingFor(17), 'Bonjour');
  assert.strictEqual(C.greetingFor(18), 'Bonsoir');
  assert.strictEqual(C.greetingFor(23), 'Bonsoir');
  assert.strictEqual(C.greetingFor(2), 'Bonsoir');
});

test('migration de l\'ancien suivi : intensité (haut = mal) → humeur (haut = bien)', () => {
  assert.strictEqual(C.moodFromLegacyIntensity(2), 10);  // curseur à fond « bien »
  assert.strictEqual(C.moodFromLegacyIntensity(10), 0);  // curseur à fond « difficile »
  assert.strictEqual(C.moodFromLegacyIntensity(6), 5);   // centre
  assert.strictEqual(C.moodFromLegacyIntensity(0), 10);  // intensité d'émotion nulle (ancien check-in) : bornée
});

// ── Ta pratique du jour ──

const P = args => C.pickDailyPractice(args);

test('pratique du jour : une tâche du psy en cours passe avant tout', () => {
  const r = P({ mood: 2, tags: ['Stress'], tasks: [{ kind: 'journal', count: 1, target: 3 }] });
  assert.strictEqual(r.source, 'psy');
  assert.strictEqual(r.screen, 'journal');
  assert.match(r.meta, /1\/3/);
});

test('pratique du jour : la tâche à l\'échéance la plus proche d\'abord, les tâches finies ignorées', () => {
  const r = P({ tasks: [
    { kind: 'journal', count: 3, target: 3, due: '2020-01-01' },
    { kind: 'petitpas', count: 0, target: 1 },
    { kind: 'exposition', count: 0, target: 1, due: '2030-05-02' },
  ] });
  assert.strictEqual(r.screen, 'ladder');
});

test('pratique du jour : une tâche « Autre » renvoie vers la liste des tâches', () => {
  assert.strictEqual(P({ tasks: [{ kind: 'autre', detail: 'Appeler ma sœur', count: 0, target: 1 }] }).screen, 'taches');
});

test('V1 : trois exercices ouverts (journal, exposition, petit pas), les autres gardés mais fermés', () => {
  assert.deepStrictEqual([...C.ACTIVE_KINDS], ['journal', 'exposition', 'petitpas']);
  assert.deepStrictEqual([...C.ACTIVE_EXERCISES.map(e => e.kind)], ['journal', 'exposition', 'petitpas']);
  assert.strictEqual(C.EXERCISES.length, 8, 'les outils fermés restent dans le code (carreaux et données gardés)');
  for (const k of ['respirer', 'experiences', 'affirmation', 'valeurs', 'inquietudes', 'defi', 'diary']) assert.strictEqual(C.isActiveKind(k), false, k);
});

test('pratique du jour : un outil fermé ne s\'ouvre jamais (expérience prévue, défi en cours, tâche)', () => {
  assert.notStrictEqual(P({ mood: 5, dueExperiment: { belief: 'x' } }).screen, 'experiments');
  assert.notStrictEqual(P({ mood: 5, pendingAffirm: { id: 3, text: 'x' } }).screen, 'affirm');
  const t = P({ tasks: [{ kind: 'inquietudes', title: 'Mes inquiétudes', count: 0, target: 1 }] });
  assert.strictEqual(t.source, 'psy');
  assert.strictEqual(t.screen, 'taches', 'tâche d\'un outil fermé → liste des tâches');
  assert.strictEqual(t.title, 'Mes inquiétudes');
  for (let m = 0; m <= 10; m++) {
    for (const tags of [[], ['Stress'], ['Inquiétude'], ['Rumination'], ['Tristesse'], ['Fatigue'], ['Colère']]) {
      const r = P({ mood: m, tags, focus: ['valeurs', 'inquietudes', 'respirer'] });
      assert.ok(r.kind === null || C.isActiveKind(r.kind), `humeur ${m} ${tags} -> ${r.kind}`);
      assert.ok(!['calm', 'valeurs', 'worry', 'diary', 'affirm', 'experiments'].includes(r.screen), `humeur ${m} ${tags} -> ${r.screen}`);
    }
  }
});

test('pratique du jour : « Mes exercices » avant l\'humeur, sauf détresse', () => {
  const focus = ['journal', 'exposition'];
  assert.strictEqual(P({ mood: 5, focus, day: 0 }).kind, 'journal');
  assert.strictEqual(P({ mood: 5, focus, day: 1 }).kind, 'exposition', 'tourne d\'un jour à l\'autre');
  assert.strictEqual(P({ mood: 5, focus, day: 1 }).source, 'focus');
  assert.strictEqual(P({ focus: ['exposition'] }).screen, 'ladder', 'sans humeur notée');
  assert.strictEqual(P({ mood: 9, focus: ['exposition'] }).screen, 'ladder', 'une bonne journée : un bon jour pour son exercice');
  for (let m = 0; m <= 3; m++) assert.strictEqual(P({ mood: m, focus }).kind, 'petitpas', `détresse ${m} : une seule petite chose`);
  assert.strictEqual(P({ mood: 5, focus, tasks: [{ kind: 'petitpas', count: 0, target: 1 }] }).source, 'psy', 'le psy passe avant');
  assert.strictEqual(P({ mood: 5, focus: ['inconnu'] }).kind, 'journal', 'un exercice inconnu est ignoré');
});

test('pratique du jour : pas d\'exposition en rotation tant que l\'échelle est vide', () => {
  const focus = ['journal', 'exposition'];
  for (let day = 0; day < 4; day++) assert.strictEqual(P({ mood: 5, focus, day, exposureReady: false }).kind, 'journal', `jour ${day}`);
  const only = P({ mood: 5, focus: ['exposition'], exposureReady: false });
  assert.strictEqual(only.screen, 'ladder');
  assert.match(only.text, /construire/, 'seul exercice choisi : on invite à construire l\'échelle');
  assert.strictEqual(only.meta, 'Pour commencer');
  assert.strictEqual(P({ mood: 2, focus: ['exposition'], exposureReady: false }).kind, 'petitpas');
});

test('petit pas prévu : le plus ancien dû aujourd\'hui ou en retard ; passe après le psy et l\'exposition en cours', () => {
  const today = '2026-12-01';
  const list = [{ id: 1, a: 'Marcher', d: '2026-12-02' }, { id: 2, a: 'Appeler ma sœur', d: '2026-12-01', t: '18:00' }, { id: 3, a: 'Ranger', d: '2026-11-30' }];
  assert.strictEqual(C.dueSmallStep(list, today).a, 'Ranger', 'en retard d\'abord');
  assert.strictEqual(C.dueSmallStep([list[0]], today), null, 'rien de dû : rien');
  const due = { a: 'Appeler ma sœur', w: 'être là pour les miens' };
  const r = P({ mood: 5, dueStep: due });
  assert.strictEqual(r.screen, 'microstep');
  assert.strictEqual(r.title, 'Appeler ma sœur');
  assert.match(r.text, /être là/);
  assert.strictEqual(P({ dueStep: due, tasks: [{ kind: 'journal', count: 0, target: 1 }] }).source, 'psy');
  assert.strictEqual(P({ dueStep: due, pendingExposure: { id: 1, text: 'x' } }).screen, 'ladder');
});

test('récap : un petit pas fait en partie est dit comme tel', () => {
  const lines = [...C.buildRecapLines({ since: '2026-11-24', practice: [
    { d: '2026-11-30', k: 'petitpas', a: 'Marcher 20 min', part: true, p: 4, m: 6 },
    { d: '2026-11-30', k: 'petitpas', a: 'Appeler ma sœur' },
  ] })];
  assert.ok(lines.some(l => /Marcher 20 min \(en partie\)/.test(l)), lines.join('\n'));
  assert.ok(lines.some(l => l === '- Appeler ma sœur'));
});

test('pratique du jour : une exposition en cours passe après le psy', () => {
  const exp = { id: 7, text: 'Deux stations' };
  const r = P({ mood: 5, pendingExposure: exp, dueExperiment: { belief: 'x' } });
  assert.strictEqual(r.screen, 'ladder');
  assert.strictEqual(r.ladderId, 7, 'ouvre directement le palier en cours');
  assert.match(r.text, /Deux stations/);
  assert.strictEqual(P({ pendingExposure: exp, tasks: [{ kind: 'journal', count: 0, target: 1 }] }).source, 'psy');
});

test('pratique du jour : humeur très basse → jamais le journal ; angoisse → respirer d\'abord (SOS), sinon un petit pas', () => {
  for (let m = 0; m <= 3; m++) {
    for (const tags of [['Stress'], ['Colère'], ['Inquiétude'], ['Stress', 'Tristesse']]) {
      const r = P({ mood: m, tags });
      assert.strictEqual(r.crisis, 'anx', `humeur ${m} ${tags} -> respirer d'abord`);
      assert.strictEqual(r.screen, 'home');
      assert.notStrictEqual(r.kind, 'journal');
    }
    for (const tags of [[], ['Tristesse'], ['Fatigue'], ['Rumination']]) {
      const r = P({ mood: m, tags });
      assert.strictEqual(r.kind, 'petitpas', `humeur ${m} ${tags} -> ${r.kind}`);
      assert.strictEqual(r.sos, true, 'lien discret vers le SOS');
    }
  }
  assert.ok(!P({ mood: 5 }).sos, 'pas de rappel du SOS hors détresse');
  assert.ok(!P({ mood: 5, tags: ['Stress'] }).crisis, 'hors détresse, pas de SOS proposé');
  assert.strictEqual(P({ mood: 2, tags: ['Stress'], pendingExposure: { id: 1, text: 'x' }, dueStep: { a: 'y' } }).crisis, 'anx', "respirer d'abord, avant une exposition ou un pas en attente");
  assert.strictEqual(P({ mood: 2, tags: ['Stress'], tasks: [{ kind: 'journal', count: 0, target: 1 }] }).source, 'psy', 'seul le psy passe devant');
});

test('pratique du jour : routage par ce qui domine (humeur moyenne)', () => {
  assert.strictEqual(P({ mood: 5, tags: ['Fatigue'] }).kind, 'petitpas');
  assert.strictEqual(P({ mood: 5, tags: ['Tristesse'] }).kind, 'petitpas');
  // Rumination : sa fonction, pas son contenu (activation comportementale) → revenir à une action.
  assert.strictEqual(P({ mood: 5, tags: ['Rumination'] }).kind, 'petitpas');
  assert.strictEqual(P({ mood: 5, tags: ['Rumination', 'Stress'] }).kind, 'petitpas');
  for (const t of ['Stress', 'Colère', 'Inquiétude']) assert.strictEqual(P({ mood: 5, tags: [t] }).kind, 'journal', t);
  assert.strictEqual(P({ mood: 5, tags: [] }).kind, 'journal');
  assert.ok(P({ mood: 5, tags: ['Stress'] }).byTag, 'ce qui domine peut garder un de ses exercices');
});

test('pratique du jour : humeur haute → prévoir un petit pas, sans humeur → le journal', () => {
  for (const m of [7, 8, 9, 10]) {
    const r = P({ mood: m });
    assert.strictEqual(r.kind, 'petitpas', `humeur ${m}`);
    assert.ok(!r.positive);
  }
  // Les phrases de « Ce qui va bien » restent prêtes pour sa réouverture : chacune invite à noter.
  for (const sug of Object.values(C.positiveEmotionSuggestions)) assert.match(sug.action, /Note/, sug.action);
  assert.strictEqual(P({}).kind, 'journal');
});

test('pratique du jour : chaque proposition pointe vers un écran réel', () => {
  for (let m = 0; m <= 10; m++) {
    for (const tags of [[], ['Stress'], ['Tristesse'], ['Rumination'], ['Fatigue'], ['Colère']]) {
      const r = P({ mood: m, tags });
      assert.ok(C.screenMap[r.screen], `écran "${r.screen}" inconnu`);
      assert.ok(r.title && r.meta, 'titre / meta manquant');
    }
  }
});

// ── Exercices, « Mes exercices », défi, carnet ──

test('EXERCISES : 8 outils, clés uniques, écrans réels rattachés à l\'onglet Exercices', () => {
  assert.strictEqual(C.EXERCISES.length, 8);
  const colors = new Set(C.PRACTICE_KINDS.map(e => e.color.toLowerCase()));
  assert.strictEqual(colors.size, C.PRACTICE_KINDS.length, 'chaque exercice a sa couleur de carreau');
  const kinds = new Set(C.PRACTICE_KINDS.map(e => e.kind));
  assert.strictEqual(kinds.size, C.PRACTICE_KINDS.length);
  for (const ex of C.EXERCISES) {
    assert.ok(C.screenMap[ex.screen], `${ex.kind} : écran ${ex.screen} inconnu`);
    assert.strictEqual(C.navMap[ex.screen], 'nav-exercices', `${ex.screen} doit dépendre de l'onglet Exercices`);
    assert.match(ex.color, /^#[0-9a-f]{6}$/i);
  }
});

test('mes exercices : rien de choisi ni de proposé → aucun tri (le hub affiche les outils ouverts à plat)', () => {
  const r = C.splitExercises({});
  assert.strictEqual(r.mine.length, 0);
  assert.strictEqual(r.others.length, C.ACTIVE_EXERCISES.length);
});

test('mes exercices : tâches du psy en cours d\'abord, puis ceux choisis ; le reste en « Autres outils »', () => {
  const r = C.splitExercises({
    focus: ['journal', 'respirer'],
    tasks: [{ kind: 'exposition', count: 0, target: 2 }, { kind: 'petitpas', count: 1, target: 1 }, { kind: 'autre', count: 0, target: 1 }],
  });
  assert.deepStrictEqual([...r.mine.map(e => e.kind)], ['exposition', 'journal']); // tâche finie, « Autre » et outil fermé ignorés
  assert.deepStrictEqual([...r.fromPsy], ['exposition', 'autre']);
  assert.strictEqual(r.mine.length + r.others.length, C.ACTIVE_EXERCISES.length, 'aucun exercice perdu ni dupliqué');
  assert.ok(!r.others.some(e => r.mine.includes(e)));
});

test('mes exercices : un exercice à la fois choisi et proposé par le psy n\'apparaît qu\'une fois', () => {
  const r = C.splitExercises({ focus: ['journal'], tasks: [{ kind: 'journal', count: 0, target: 3 }] });
  assert.deepStrictEqual([...r.mine.map(e => e.kind)], ['journal']);
});

test('défi du jour (fermé en V1) : seulement après un exercice fait aujourd\'hui, ou s\'il a déjà été relevé', () => {
  const today = '2026-11-11';
  assert.strictEqual(C.defiVisible({ practice: [], today }), false);
  assert.strictEqual(C.defiVisible({ practice: [{ d: '2026-11-10', k: 'journal' }], today }), false, 'exercice de la veille');
  assert.strictEqual(C.defiVisible({ practice: [{ d: today, k: 'defi' }], today }), false, 'un défi ne compte pas comme exercice');
  assert.strictEqual(C.defiVisible({ practice: [{ d: today, k: 'journal' }], today }), true);
  assert.strictEqual(C.defiVisible({ practice: [], saved: { date: today, answer: 'filtre' }, today }), true, 'le retour reste visible');
  assert.strictEqual(C.defiVisible({ practice: [], saved: { date: '2026-11-10', answer: 'filtre' }, today }), false);
});

test('carnet : une rubrique vide n\'occupe pas de case ; le plan n\'est en avant qu\'après la thérapie ou s\'il est commencé', () => {
  const empty = C.carnetSections({});
  assert.strictEqual(empty.tiles.length, 0);
  assert.deepStrictEqual([...empty.starters.map(t => t.screen)], ['cards'], 'seules les rubriques qu\'on remplit sur place gardent une ligne (Ce qui va bien est fermé en V1)');
  assert.strictEqual(empty.planProminent, false);
  assert.strictEqual(C.carnetSections({ therapyDone: true }).planProminent, true);
  assert.strictEqual(C.carnetSections({ planFilled: 1 }).planProminent, true);
  const some = C.carnetSections({ counts: { cards: 2, jhistory: 1, valeurs: 3, diary: 4 } });
  assert.deepStrictEqual([...some.tiles.map(t => t.screen)], ['cards', 'jhistory'], 'outils fermés : rubriques masquées');
  for (const t of [...empty.starters, ...some.tiles]) assert.ok(C.screenMap[t.screen], `écran ${t.screen} inconnu`);
});

test('défi du jour : 3 réponses distinctes dont la bonne, pour chaque pensée', () => {
  C.quizData.forEach((q, i) => {
    const opts = C.defiOptions(q, i);
    assert.strictEqual(opts.length, 3);
    assert.strictEqual(new Set(opts).size, 3, `doublon pour la question ${i}`);
    assert.ok(opts.includes(q.schema), `bonne réponse absente (question ${i})`);
    opts.forEach(k => assert.ok(C.schemaLabels[k]));
  });
});

test('pièges de pensée : 10 pièges cohérents partout (journal, exemples, défi)', () => {
  // Les 9 distorsions du cours (Beck, Psy.link) + « lecture de pensée » et « catastrophisme »
  // (inférence arbitraire, vocabulaire de Burns) ; « filtre mental » = abstraction sélective.
  const keys = Object.keys(C.schemas).sort();
  assert.strictEqual(keys.length, 10);
  assert.deepStrictEqual(Object.keys(C.schemaExamples).sort(), keys);
  assert.deepStrictEqual(Object.keys(C.schemaLabels).sort(), keys);
  for (const k of ['emotionnel', 'devrais', 'etiquetage', 'minimisation']) assert.ok(C.schemas[k], `piège ${k} manquant`);
  for (const k of keys) assert.ok(C.quizData.some(q => q.schema === k), `aucune pensée du défi pour ${k}`);
});

test('re-cotation du journal : message non culpabilisant même si l\'émotion monte', () => {
  assert.match(C.rerateVerdict(8, 4), /baissé de 4/);
  assert.match(C.rerateVerdict(5, 5), /information utile/);
  assert.doesNotMatch(C.rerateVerdict(3, 6), /échec|raté|mauvais/i);
  // Constat, pas d'allégation d'efficacité (« c'est ce que fait une pensée plus juste »).
  assert.doesNotMatch(C.rerateVerdict(8, 4), /pensée plus juste|grâce|preuve/i);
});

test('cartes et phrases du SOS : aucune réassurance médicale (rien n\'a été examiné)', () => {
  // Elles s'affichent aussi sur le widget, sans le texte d'explication de leur thème.
  const all = [...Object.values(C.copingPresets).flatMap(c => [c.mechanism, ...c.cards]), ...C.anchorPhrases];
  for (const t of all) {
    assert.doesNotMatch(t, /crise cardiaque|infarctus|inoffensi|dangereu|en danger|m'étouffer|paralyse/i, t);
  }
});

test('synthèse du suivi : pas de tendance avant 3 jours notés', () => {
  assert.match(C.moodInsight([5, 6], []), /quelques jours/);
  assert.match(C.moodInsight([5, 6, 7], []), /Moyenne 6,0\/10/);
  assert.match(C.moodInsight([7, 7, 7], [4, 4, 4]), /plus haut/);
});

// ── Boussole des valeurs (ACT) ──

test('VALUES_DOMAINS : les 10 domaines du questionnaire de Wilson, complets, liens d\'écran valides', () => {
  assert.strictEqual(C.VALUES_DOMAINS.length, 10);
  assert.deepStrictEqual([...C.VALUES_DOMAINS.map(d => d.key)],
    ['famille', 'amour', 'parent', 'amis', 'travail', 'formation', 'loisirs', 'spirituel', 'engagement', 'sante']);
  const keys = new Set();
  for (const d of C.VALUES_DOMAINS) {
    assert.ok(d.key && !keys.has(d.key), `clé dupliquée ou manquante : "${d.key}"`);
    keys.add(d.key);
    assert.ok(d.emoji && d.label && d.desc, `domaine "${d.key}" incomplet`);
    assert.strictEqual(d.values.length, 3, `"${d.key}" : 3 valeurs-exemples attendues`);
    assert.strictEqual(d.actions.length, 4, `"${d.key}" : 4 micro-actions attendues`);
    for (const a of d.actions) {
      assert.ok(a.text && a.text.length > 10, `micro-action vide ou trop courte (${d.key})`);
      if (a.screen) assert.ok(C.screenMap[a.screen], `screen "${a.screen}" (${d.key}) n'existe pas dans screenMap`);
    }
  }
});

test('getValuesProfile : seuils documentés (faible ≤4, écart ≥3, sinon aligné)', () => {
  const cases = [
    [4, 0, 'faible'], [4, 10, 'faible'], [0, 0, 'faible'],
    [5, 2, 'ecart'], [10, 7, 'ecart'], [10, 0, 'ecart'],
    [5, 3, 'aligne'], [10, 8, 'aligne'], [5, 10, 'aligne'],
  ];
  for (const [imp, align, expected] of cases) {
    assert.strictEqual(C.getValuesProfile(imp, align), expected, `(imp:${imp}, align:${align}) devrait donner "${expected}"`);
  }
});

test('feedback spiritualité faible : variante dédiée, non culpabilisante, réservée à ce domaine', () => {
  assert.strictEqual(C.valuesFeedbackFor('spirituel', 3, 5), C.VALUES_FEEDBACK.faibleSpirituel);
  assert.strictEqual(C.valuesFeedbackFor('travail', 3, 5), C.VALUES_FEEDBACK.faible);
  assert.strictEqual(C.valuesFeedbackFor('spirituel', 8, 2), C.VALUES_FEEDBACK.ecart); // la variante ne s'applique qu'au profil faible
});

test('pickFocusDomain : plus grand écart parmi les importants, sinon le plus important', () => {
  // Deux écarts : le plus grand gagne
  const r1 = C.pickFocusDomain([
    { key: 'travail', imp: 8, align: 4 },  // écart 4
    { key: 'famille', imp: 9, align: 2 },  // écart 7 → cap
    { key: 'sante', imp: 3, align: 1 },    // faible, ignoré
  ]);
  assert.strictEqual(r1.rating.key, 'famille');
  assert.strictEqual(r1.mode, 'ecart');
  // Tout aligné ou peu investi : on nourrit le plus important
  const r2 = C.pickFocusDomain([
    { key: 'amis', imp: 7, align: 6 },
    { key: 'loisirs', imp: 9, align: 8 },  // le plus important → cap
    { key: 'spirituel', imp: 2, align: 2 },
  ]);
  assert.strictEqual(r2.rating.key, 'loisirs');
  assert.strictEqual(r2.mode, 'entretien');
});

test('pratique du jour : thérapie terminée → « Ton engagement », jamais « Proposé par ton psy »', () => {
  const tasks = [{ kind: 'exposition', count: 0, target: 2 }];
  assert.match(C.pickDailyPractice({ tasks }).meta, /^Proposé par ton psy/);
  const after = C.pickDailyPractice({ tasks, therapyDone: true });
  assert.match(after.meta, /^Ton engagement/);
  assert.ok(!/psy/.test(after.meta));
});

test('point du mois : seulement après la thérapie, avec des signaux, tous les 30 jours, hors report', () => {
  const plan = { signals: 'Je dors mal\nJ\'évite mes amis', createdAt: '2026-06-01' };
  const after = { therapyDone: true, therapyDoneAt: '2026-08-01' };
  assert.strictEqual(C.planCheckinDue({ plan, today: '2026-10-17' }), false, 'pendant la thérapie : jamais sur l\'accueil');
  assert.strictEqual(C.planCheckinDue({ plan: { createdAt: '2026-01-01' }, today: '2026-10-17', ...after }), false, 'pas de signal : jamais');
  assert.strictEqual(C.planCheckinDue({ plan: { signals: '  \n ', createdAt: '2026-01-01' }, today: '2026-10-17', ...after }), false, 'signaux vides');
  assert.strictEqual(C.planCheckinDue({ plan, today: '2026-08-20', ...after }), false, 'thérapie finie depuis moins de 30 jours (même si le plan est ancien)');
  assert.strictEqual(C.planCheckinDue({ plan, today: '2026-08-31', ...after }), true, '30 jours après la fin de la thérapie');
  assert.strictEqual(C.planCheckinDue({ plan, checkins: [{ d: '2026-10-10', seen: [] }], today: '2026-10-17', ...after }), false, 'point récent');
  assert.strictEqual(C.planCheckinDue({ plan, checkins: [{ d: '2026-09-10', seen: [] }], today: '2026-10-17', ...after }), true, 'dernier point il y a plus de 30 jours');
  assert.strictEqual(C.planCheckinDue({ plan, today: '2026-10-17', snoozeUntil: '2026-10-20', ...after }), false, 'reporté');
  assert.strictEqual(C.planCheckinDue({ plan, today: '2026-10-21', snoozeUntil: '2026-10-20', ...after }), true, 'report passé');
  assert.strictEqual(C.planCheckinDue({ plan: { signals: 'X', createdAt: '2026-10-01' }, today: '2026-10-17', ...after }), false, 'plan rempli après la fin : 30 jours après le plan');
  assert.strictEqual(C.planCheckinDue({ plan: { signals: 'X', updatedAt: '2026-01-01' }, today: '2026-10-17', therapyDone: true }), true, 'ancien plan, date de fin inconnue : updatedAt');
});

test('point du mois : message jamais alarmant, renvoi vers la séance seulement pendant la thérapie', () => {
  const none = C.planCheckinMessage(0, false);
  assert.ok(!/rechute|séance/.test(none));
  const one = C.planCheckinMessage(1, false);
  assert.match(one, /^Un signal/);
  assert.match(one, /n'est pas une rechute/);
  assert.match(one, /prochaine séance/);
  assert.match(C.planCheckinMessage(3, false), /^3 signaux/);
  assert.ok(!/séance/.test(C.planCheckinMessage(2, true)), 'thérapie terminée : pas de « prochaine séance »');
});

test('petit pas : plaisir et maîtrise, retour jamais culpabilisant', () => {
  assert.strictEqual(C.microStepReply(null, null), '');
  const low = C.microStepReply(1, 0);
  assert.match(low, /pas un échec/);
  assert.ok(!/devrais|dois|faut/.test(low));
  assert.match(C.microStepReply(null, 7), /^Noté/, 'une seule des deux cotations suffit');
  assert.match(C.microStepReply(2, 6), /^Noté/, 'la maîtrise compte autant que le plaisir');
});

test('petit pas : « ce qui te fait du bien » seulement à partir de 3 cotations, actions répétées, triées', () => {
  const e = (a, p, m) => ({ k: 'petitpas', a, p, m });
  assert.strictEqual(C.rankSmallSteps([e('Marcher', 8, 6), e('Marcher', 6, 6)]).length, 0, 'moins de 3 cotations');
  const log = [
    e('Marcher', 8, 6), e('Marcher', 6, 8),
    e('Ranger', 2, 9), e('Ranger', 2, 7),
    e('Musique', 9, 1),
    { k: 'petitpas', a: 'Eau' },            // non coté : ignoré
    { k: 'journal', a: 'x', p: 10, m: 10 }, // autre exercice : ignoré
  ];
  const r = C.rankSmallSteps(log);
  assert.strictEqual(JSON.stringify(r.map(x => x.action)), JSON.stringify(['Marcher', 'Ranger']), 'Musique une seule fois : pas encore classée');
  assert.strictEqual(r[0].n, 2);
  assert.strictEqual(r[0].p, 7);
  assert.strictEqual(r[1].m, 8, 'une action peu agréable mais accomplie reste visible');
});

test('inquiétudes : moment fixe, pas au coucher', () => {
  assert.match(C.worryTimeAdvice('18:00'), /même heure/);
  assert.match(C.worryTimeAdvice('22:30'), /avant de dormir/);
  assert.match(C.worryTimeAdvice('00:15'), /avant de dormir/);
  assert.strictEqual(C.worryTimeAdvice(''), '');
});

test('moment d\'inquiétude : avant l\'heure, inviter à reporter (sans bloquer)', () => {
  assert.match(C.worryPendingText(0, '10:00', '18:00'), /Rien n'attend/);
  assert.match(C.worryPendingText(2, '10:00', '18:00'), /2 inquiétudes t'attendent\. Ton moment est à 18 h : si tu peux, laisse-les attendre/);
  assert.match(C.worryPendingText(1, '10:00', '18:30'), /à 18 h 30 : si tu peux, laisse-la/);
  assert.strictEqual(C.worryPendingText(1, '18:05', '18:00'), "1 inquiétude t'attend.");
});

test('inquiétudes : bilan du moment, accords et ton non culpabilisant', () => {
  assert.match(C.worrySessionSummary(['actuel']), /^1 plan d'action\./);
  assert.match(C.worrySessionSummary(['actuel', 'actuel', 'hypo', 'gone', 'gone']), /^2 plans d'action, 1 «\u00a0et si…\u00a0» laissé de côté, 2 qui ne t'inquiètent plus\./);
  assert.match(C.worrySessionSummary([]), /ce n'est pas grave/);
  assert.match(C.worrySessionSummary(['hypo']), /attendra le prochain/);
});



// ── Récap pour le psy ──

test('récap : agenda en tête, puis tâches et ce qui a été fait dans la semaine ; rubriques vides absentes', () => {
  const since = '2026-11-18';
  const empty = [...C.buildRecapLines({ since })].join('\n');
  assert.doesNotMatch(empty, /aborder|Expositions|Expériences|Inquiétudes|Petits pas|affirmer|valeurs/);
  const txt = [...C.buildRecapLines({
    since, exercises: 4, moodAvg: 5.5, topics: 'La dispute de mardi\n\n  Mon exposition ratée ',
    ladder: { steps: [{ text: 'Deux stations', sessions: [
      { date: '2026-11-20', fear: 'Malaise', beliefBefore: 70, beliefAfter: 30, safety: 'téléphone', outcome: 'Rien', learned: 'Je peux' },
      { date: '2026-11-01', fear: 'Ancienne', beliefBefore: 90, beliefAfter: 80 },
    ] }] },
    affirm: { steps: [{ text: 'Refuser', sessions: [{ date: '2026-11-21', fear: 'Il se vexe', beliefBefore: 80, beliefAfter: 20, outcome: "D'accord" }] }] },
    experiments: [{ belief: 'On me jugera', beliefStart: 60, beliefEnd: 20, prediction: 'Soupir', observation: 'Aide', doneAt: '2026-11-19' },
      { belief: 'Pas finie', observation: null }],
    worries: [{ s: 'actuel', sortedAt: '2026-11-19' }, { s: 'hypo', sortedAt: '2026-11-20' }, { s: 'wait' }],
    practice: [{ d: '2026-11-19', k: 'petitpas', a: "Boire de l'eau", p: 3, m: 6 }, { d: '2026-11-19', k: 'valeurs', a: 'Appeler ma sœur', v: 'famille' }],
  })].join('\n');
  assert.ok(txt.indexOf('Ce que je veux aborder') < txt.indexOf('Exercices faits'), "l'agenda passe en premier");
  assert.match(txt, /- La dispute de mardi\n- Mon exposition ratée/);
  assert.match(txt, /Deux stations : « Malaise », croyance 70 → 30 \/100 \(sans : téléphone\)/);
  assert.doesNotMatch(txt, /Ancienne/, 'hors de la semaine');
  assert.match(txt, /M'affirmer :\n- Refuser : « Il se vexe », croyance 80 → 20/);
  assert.match(txt, /On me jugera : croyance 60 → 20/);
  assert.doesNotMatch(txt, /Pas finie/);
  assert.match(txt, /Inquiétudes triées : 2 \(1 plan d'action, 1 « et si… »/);
  assert.match(txt, /Boire de l'eau \(plaisir 3\/10, accompli 6\/10\)/);
  assert.match(txt, /Appeler ma sœur \(Relations familiales\)/);
});

test("M'affirmer : les 11 droits de la fiche patient", () => {
  assert.strictEqual(C.AFFIRM_RIGHTS.length, 11);
  assert.match(C.AFFIRM_RIGHTS[0], /Dire non sans me sentir coupable/);
  const i = C.AFFIRM_RIGHTS.findIndex(r => r.startsWith('Être'));
  assert.strictEqual(C.affirmRightText(i), "J'ai le droit d'être illogique dans mes choix.");
  assert.strictEqual(C.affirmRightText(0), "J'ai le droit de dire non sans me sentir coupable.");
});
