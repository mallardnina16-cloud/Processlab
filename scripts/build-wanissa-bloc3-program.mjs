#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════════════════════
// build-wanissa-bloc3-program.mjs
//
// Génère programs/wanissa/bloc3-muscu-cardio.json : bloc 3 de Wanissa — en
// salle, 3 séances/sem pendant 4 semaines. Objectif : perte de gras en gardant
// le muscle. Format de chaque séance (~60 min) :
//   échauffement + préparation du dos → 3 exercices de musculation pure
//   (charges lourdes, le muscle reste stimulé) → 20-25 min de cardio → retour
//   au calme.
//   1. Bas du corps (fente bulgare, RDL unilatéral, triset leg curl / band walk /
//      pont unilatéral)                          + HIIT vélo (sprints)
//   2. Haut du corps (tractions assistées, rowing 1 bras, pompes inclinées)
//                                                  + circuit HIIT (burpees step-back…)
//   3. Full body (step-up, chest press / rowing machine, biset hip thrust +
//      abduction)                                  + sprints rameur en EMOM
// Exercices de muscu renouvelés par rapport au bloc 2. Pas de tapis (elle n'aime
// pas), pas de battle rope (pas dispo).
// Rameur et burpees ajoutés à la demande de la coach, en version protégée :
// burpee step-back sans saut ni pompe, rameur damper 4-5, dos jamais enroulé,
// repli sur le vélo si le dos tire.
//
//   node scripts/build-wanissa-bloc3-program.mjs
//   node scripts/seed-program.mjs programs/wanissa/bloc3-muscu-cardio.json --dry-run
//
// Contexte : tassement vertébral T12-L1 ancien → mêmes règles dos qu'au bloc 2 :
// pas de flexion du dos sous charge, pas de saut ni de swing, préparation du
// dos + retour au calme, règle
// douleur 0-10, RDL unilatéral toujours à 2 répétitions en réserve.
// Elle bouge peu en dehors des séances → objectif de pas quotidien progressif
// (le NEAT pèse plus lourd que 3 séances dans la dépense de la semaine).
// Progression : charges maintenues / légèrement montées sur la muscu (on ne
// perd pas le muscle en déficit), densité du cardio qui monte chaque semaine.
// ══════════════════════════════════════════════════════════════════════════════

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exBlock, circuitBlock, warmupBlock, makeWorkout, makeIdGen } from "./lib/programBlocks.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, "../programs/wanissa/bloc3-muscu-cardio.json");
const WEEKS = 4;

// ── GIFs ─────────────────────────────────────────────────────────────────────
const edb = (id) => `https://static.exercisedb.dev/media/${id}.gif`;
const repo = (f) => `https://raw.githubusercontent.com/mallardnina16-cloud/Processlab/main/public/exercise-gifs/${f}.gif`;

const GIF = {
  // Échauffement / préparation du dos
  "Vélo (échauffement)": edb("H1PESYI"),
  "Respiration 90/90": null,
  "Open book (rotation thoracique allongée)": null,
  "Bird-dog": null,
  "Hip thrust au sol (glute bridge)": edb("u0cNiij"),
  "Band pull-apart": edb("sTfvVsG"),
  "Charnière de hanche (poids du corps)": edb("rR0LJzx"),
  "Marche latérale élastique (band walk)": edb("O95afRA"),
  // Séance 1
  "Fentes bulgares aux haltères": edb("qx4fgX7"),
  "RDL unilatéral haltère": edb("gKozT8X"),
  "Leg curl assis": edb("Zg3XY7P"),
  "Pont fessier unilatéral": edb("rmEukuS"),
  "Vélo (sprint)": edb("H1PESYI"),
  // Séance 2
  "Tractions assistées (machine)": edb("kiJ4Z2K"),
  "Bear plank + touches d'épaules": edb("h1ezqSu"),
  "Rowing haltère 1 bras (appui sur banc)": edb("C0MA9bC"),
  "Pompes inclinées (mains sur banc)": edb("B1EVP9F"),
  "Face pull": edb("ZfyAGhK"),
  "Burpees": edb("dK9394r"),
  "Fentes arrière alternées rapides": edb("SSsBDwB"),
  "Shadow boxing (mini-haltères)": edb("hoXt6wv"),
  "Squat sumo haltère": repo("squat-sumo"),
  "Farmer carry rapide": edb("qPEzJjA"),
  // Séance 3
  "Step-up haltères": edb("aXtJhlg"),
  "Chest press à la machine": edb("DOoWcnA"),
  "Rowing assis à la machine": edb("7I6LNUG"),
  "Hip thrust barre": repo("hip-thrust"),
  "Abduction assise à la machine": edb("CHpahtl"),
  "Rameur (sprint)": null,
  // Fin de séance
  "Retour au calme : étirements du dos": edb("sU5BrfP"),
};

const gif = (name) => {
  if (!(name in GIF)) throw new Error(`GIF manquant pour "${name}"`);
  return GIF[name];
};

// P(s1, s2, s3, s4)(w) : valeur de la semaine w
const P = (...v) => (w) => v[w];

// ── Intensité en langage clair ───────────────────────────────────────────────
const CHARGE = [
  "Charge : ce sont de nouveaux exercices, cette semaine on trouve tes charges. À la fin de chaque série, il doit te rester 2 répétitions possibles. Note tes poids : ce sera ta base.",
  "Charge : à la fin de chaque série, il doit te rester 2 répétitions possibles. Si c'était facile la semaine dernière, monte un peu.",
  "Charge : à la fin de chaque série, il ne doit te rester que 1 à 2 répétitions possibles. Même si le cardio fatigue, on ne baisse pas les poids.",
  "Charge : à la fin de chaque série, il ne doit te rester que 1 à 2 répétitions possibles. Essaie de battre tes poids ou tes répétitions de la semaine 3.",
];
const withCharge = (note, w) => `${CHARGE[w]}\n\n${note}`;

// ── Blocs avec GIF ───────────────────────────────────────────────────────────
const ex = (id, w, { charged = true, equipment, note, ...o }) => ({
  ...exBlock(id, { ...o, note: charged ? withCharge(note, w) : note }),
  ...(equipment ? { equipment } : {}),
  photo: gif(o.name),
});

const circuit = (id, opts, idGen) => {
  const b = circuitBlock(id, opts, idGen);
  b.exercises = b.exercises.map((e, i) => ({
    ...e,
    ...(opts.exercises[i].equipment ? { equipment: opts.exercises[i].equipment } : {}),
    photo: gif(e.name),
  }));
  return b;
};

const warmup = (id, list, idGen) => {
  const b = warmupBlock(id, list, idGen);
  b.exercises = b.exercises.map((e) => ({ ...e, photo: gif(e.name) }));
  return b;
};

// ── Préparation du dos (début de chaque séance, version courte) ──────────────
const PREPA_DOS = [
  { name: "Respiration 90/90", reps: "5 respirations",
    note: "Sur le dos, pieds posés au mur, genoux et hanches à 90°. Inspire par le nez, puis expire longuement par la bouche en rentrant le nombril : le bas du dos se pose au sol." },
  { name: "Open book (rotation thoracique allongée)", reps: "6 / côté",
    note: "Allongée sur le côté, genoux pliés devant toi, bras tendus l'un sur l'autre. Ouvre le bras du dessus vers l'arrière en suivant ta main du regard. Les genoux restent collés." },
  { name: "Bird-dog", reps: "6 / côté",
    note: "À quatre pattes, dos plat. Tends un bras et la jambe opposée, tiens 3 secondes, reviens. Le bassin ne tourne pas." },
  { name: "Hip thrust au sol (glute bridge)", reps: "12",
    note: "Sur le dos, pieds à plat. Monte le bassin en serrant les fesses, côtes basses, sans creuser le bas du dos." },
];

// ── Retour au calme (fin de chaque séance) ───────────────────────────────────
const retourAuCalme = (id) => ex(id, 0, {
  name: "Retour au calme : étirements du dos", sets: 1, reps: "5 min", mode: "time", duration: 300, rest: 0,
  weightType: "poids du corps", charged: false,
  note: "À faire à chaque fin de séance, pour soulager ton dos :\n\n• Étirement du psoas (un genou au sol, bassin basculé en arrière) : 30 s / côté\n• Étirement des fessiers allongée en « figure 4 » : 30 s / côté\n• Étirement des ischios allongée avec une sangle, jambe tendue, dos au sol : 30 s / côté\n• Suspension à la barre (pieds qui frôlent le sol si besoin) : 2 × 20 s\n\nPas d'étirement qui arrondit le dos (genoux à la poitrine, posture de l'enfant).",
});

// ── Textes de séance ─────────────────────────────────────────────────────────
const PHASE = [
  "Semaine 1/4 — Nouveau format : on garde la musculation lourde (c'est elle qui protège ton muscle et ta silhouette), et on ajoute du cardio à chaque séance pour brûler plus. Les exercices de muscu sont nouveaux : cette semaine, on prend les repères et on trouve tes charges.",
  "Semaine 2/4 — Même muscu, un peu plus de cardio : les temps d'effort s'allongent.",
  "Semaine 3/4 — On densifie : plus d'effort, moins de récupération sur le cardio. Les charges de muscu ne baissent pas.",
  "Semaine 4/4 — La semaine la plus dense du bloc. Objectif : battre tes poids de la semaine 3 et finir tous les tours de cardio. Bilan à la fin de la semaine.",
];

const PAS = ["7 000", "8 000", "9 000", "10 000"];

const REGLES = (w) => [
  `En dehors des séances (le plus important pour perdre du gras) : objectif ${PAS[w]} pas par jour cette semaine. Trois séances, c'est 3 heures sur 168 : c'est ce que tu fais le reste de la semaine qui fait la différence. Astuces : 10-15 min de marche après les repas, les appels au téléphone en marchant, descendre un arrêt plus tôt, les escaliers.`,
  "Ton dos d'abord : avant la séance, note ta douleur de 0 à 10. Jusqu'à 3/10, séance normale. Au-dessus de 3, ou si la douleur monte : baisse les charges de 20 %, remplace le RDL unilatéral par un pont fessier au sol, et fais tout le cardio sur le vélo à allure modérée (pas de rameur ni de burpees ce jour-là).",
  "Cardio : le HIIT, c'est « dur mais tenable » — sur une échelle de 1 à 10, l'effort est à 8. Tu dois pouvoir finir TOUS les tours. Si tu n'arrives plus à parler du tout pendant la récupération, ralentis l'effort suivant.",
  "Nutrition : on ne fait pas de régime strict. On garde des protéines à chaque repas (120 à 140 g par jour) et on retire surtout les extras : grignotage, boissons sucrées, sauces. Si l'appétit manque à nouveau, on en parle : on ne saute pas de repas.",
].join("\n\n");

const desc = (w, intro) => [PHASE[w], intro, REGLES(w)].join("\n\n");

// Cardio HIIT : temps d'effort / récupération par semaine (cycle de 60 s)
const HIIT_WORK = [30, 35, 40, 40];
const hiitRest = (w) => 60 - HIIT_WORK[w];

// ════════════════════════════════════════════════════════════════════════════
// SÉANCE 1 — Bas du corps + HIIT vélo
// ════════════════════════════════════════════════════════════════════════════
const VELO_ROUNDS = [10, 12, 12, 14];
const s1 = (w, id) => [
  warmup(id(), [
    { name: "Vélo (échauffement)", reps: "3 min", note: "Allure progressive, tu dois avoir chaud à la fin." },
    ...PREPA_DOS,
    { name: "Charnière de hanche (poids du corps)", reps: "10",
      note: "Mains sur les hanches, genoux souples, recule les fesses en gardant le dos plat, puis reviens en serrant les fesses. On répète le geste du RDL unilatéral sans charge." },
    { name: "Marche latérale élastique (band walk)", reps: "12 pas / côté",
      note: "Élastique au-dessus des genoux, demi-flexion, petits pas sur le côté en gardant l'élastique tendu. Tes fessiers s'allument avant les fentes." },
  ], id),
  ex(id(), w, {
    name: "Fentes bulgares aux haltères", sets: 4, reps: P("8 / jambe", "8-10 / jambe", "8-10 / jambe", "10 / jambe")(w), rest: 90,
    weightType: "haltères", equipment: "Banc, haltères", tempo: "3-0-1-0",
    note: "MUSCU 1/3. Dos au banc, le dessus du pied arrière posé dessus, un haltère dans chaque main le long du corps. Pied avant assez loin pour que le genou reste au-dessus de la cheville. Descends en 3 secondes, buste légèrement penché en avant (ça cible les fessiers), puis pousse dans le talon avant pour remonter. Commence par ta jambe la plus faible et fais le même nombre de l'autre côté. Si l'équilibre est difficile au début : une main sur un support, un seul haltère dans l'autre main.",
  }),
  ex(id(), w, {
    name: "RDL unilatéral haltère", sets: 3, reps: "10 / jambe", rest: 75, charged: false,
    weightType: "haltères", equipment: "Haltère, support pour la main",
    note: [
      "MUSCU 2/3. Charge : il te reste TOUJOURS au moins 2 répétitions en fin de série. C'est un exercice de contrôle, pas de charge lourde : ton dos d'abord.",
      "Un haltère dans la main opposée à la jambe d'appui, l'autre main posée sur un support (rack, banc haut) pour l'équilibre. Genou d'appui légèrement fléchi. Recule la jambe libre en penchant le buste vers l'avant, dos plat, jusqu'à sentir l'étirement de l'ischio et de la fesse. Le bassin reste horizontal (il ne s'ouvre pas sur le côté). Remonte en poussant la hanche vers l'avant et en serrant la fesse.",
    ].join("\n\n"),
  }),
  circuit(id(), {
    rounds: 3, restBetweenRounds: 75,
    exercises: [
      { name: "Leg curl assis", reps: "12", weightType: "machine", equipment: "Machine leg curl assis",
        technique: P("", "", "Descente en 3 s", "Descente en 3 s")(w),
        note: withCharge("MUSCU 3/3 — TRISET : leg curl → marche latérale → pont fessier unilatéral, puis 1 min 15 de repos.\n\nDos bien calé contre le dossier, le boudin du haut bloque les cuisses. Ramène les talons sous le siège, tiens 1 seconde, remonte en contrôlant." + (w >= 2 ? "\n\nCette semaine : remontée lente en 3 secondes." : ""), w) },
      { name: "Marche latérale élastique (band walk)", reps: "15 pas / côté", weightType: "élastique", equipment: "Mini-band",
        note: "Élastique au-dessus des genoux (ou aux chevilles pour plus dur), demi-flexion, buste droit. Petits pas sur le côté sans que les pieds se touchent : l'élastique reste tendu tout le temps. Tu dois brûler sur le côté des fesses." },
      { name: "Pont fessier unilatéral", reps: "12 / jambe", weight: P("", "", "haltère sur la hanche", "haltère sur la hanche")(w), weightType: P("poids du corps", "poids du corps", "haltères", "haltères")(w),
        note: "Sur le dos, un pied à plat près des fesses, l'autre jambe tendue en l'air (ou genou ramené vers la poitrine). Monte le bassin en poussant dans le talon, serre la fesse 1 seconde en haut, redescends lentement. Le bassin reste bien horizontal, il ne bascule pas du côté de la jambe en l'air. Côtes basses, pas de cambrure." + (w >= 2 ? "\n\nCette semaine : un haltère posé sur la hanche de la jambe qui travaille." : "") },
    ],
  }, id),
  circuit(id(), {
    rounds: VELO_ROUNDS[w], restBetweenRounds: 0, intervalMode: true,
    exercises: [
      { name: "Vélo (sprint)", reps: `${HIIT_WORK[w]} s`, mode: "time", duration: HIIT_WORK[w], workTime: HIIT_WORK[w], restTime: hiitRest(w),
        weightType: "poids du corps", equipment: "Vélo ou air bike",
        note: `CARDIO — HIIT VÉLO (${VELO_ROUNDS[w]} min) : ${VELO_ROUNDS[w]} tours de ${HIIT_WORK[w]} s à fond / ${hiitRest(w)} s en pédalant tout doucement. Commence par 2 min de pédalage tranquille.\n\nRésistance moyenne à forte : tu dois sentir les jambes travailler, pas juste mouliner. Reste assise, buste droit, ventre gainé. Air bike si ta salle en a un (les bras travaillent aussi, ça brûle plus).` },
    ],
  }, id),
  retourAuCalme(id()),
];

// ════════════════════════════════════════════════════════════════════════════
// SÉANCE 2 — Haut du corps + circuit HIIT
// ════════════════════════════════════════════════════════════════════════════
const CIRCUIT_ROUNDS = [3, 3, 4, 4];  // 5 exos par tour
const s2 = (w, id) => {
  const t = HIIT_WORK[w], r = hiitRest(w), n = CIRCUIT_ROUNDS[w];
  const hiit = (name, extra, note) => ({ name, reps: `${t} s`, mode: "time", duration: t, workTime: t, restTime: r, weightType: "poids du corps", ...extra, note });
  return [
    warmup(id(), [
      { name: "Vélo (échauffement)", reps: "3 min", note: "Allure progressive." },
      ...PREPA_DOS,
      { name: "Band pull-apart", reps: "15", note: "Bras tendus devant, écarte l'élastique jusqu'à la poitrine en serrant les omoplates." },
    ], id),
    circuit(id(), {
      rounds: 4, restBetweenRounds: 75,
      exercises: [
        { name: "Tractions assistées (machine)", reps: "6-8", weightType: "machine", equipment: "Machine à tractions assistées",
          note: withCharge("MUSCU 1/3 — SUPERSET : enchaîne avec le bear plank, puis 1 min 15 de repos.\n\nGenoux sur la plateforme, prise un peu plus large que les épaules (ou prise neutre si la machine le permet). Descends les épaules loin des oreilles, puis tire jusqu'à ce que le menton passe la barre, coudes vers les côtes. Redescends en 3 secondes jusqu'aux bras presque tendus. Ventre gainé, jambes immobiles : ne te balance pas. Plus le contrepoids est léger, plus c'est dur : note ton réglage et essaie de le baisser au fil des semaines.", w) },
        { name: "Bear plank + touches d'épaules", reps: P("8 / côté", "10 / côté", "10 / côté", "12 / côté")(w), weightType: "poids du corps",
          note: "À quatre pattes, genoux décollés de 2-3 cm, dos plat. Touche l'épaule opposée avec une main, repose, change. Le bassin ne bouge PAS : imagine un verre d'eau posé sur ton dos." },
      ],
    }, id),
    ex(id(), w, {
      name: "Rowing haltère 1 bras (appui sur banc)", sets: 3, reps: "10-12 / bras", rest: 60,
      weightType: "haltères", equipment: "Banc, haltère",
      technique: P("", "", "Pause 1 s en haut", "Pause 1 s en haut")(w),
      note: "MUSCU 2/3. Une main et le genou du même côté sur le banc, l'autre pied au sol, dos plat et parallèle au sol : le banc porte ton buste, ton bas du dos ne travaille pas. Tire l'haltère vers la hanche (pas vers l'épaule), coude près du corps, puis redescends lentement en laissant l'épaule s'étirer. Le buste ne tourne pas." + (w >= 2 ? "\n\nCette semaine : tiens 1 seconde en haut, omoplate serrée." : ""),
    }),
    circuit(id(), {
      rounds: 3, restBetweenRounds: 60,
      exercises: [
        { name: "Pompes inclinées (mains sur banc)", reps: P("8-10", "10-12", "10-12", "12-15")(w), weightType: "poids du corps", equipment: "Banc ou barre de rack",
          note: "MUSCU 3/3 — SUPERSET : enchaîne avec le face pull, puis 1 min de repos.\n\nMains sur un banc (ou une barre de rack, plus haute = plus facile), corps gainé de la tête aux talons, fesses serrées. Descends la poitrine vers le banc en 2 secondes, coudes à 45° du corps, puis pousse. Le bassin ne s'affaisse pas : s'il tombe, monte les mains plus haut." },
        { name: "Face pull", reps: "15", weightType: "poulie", equipment: "Poulie haute, corde",
          note: withCharge("Poulie à hauteur du visage, corde en main, un pas en arrière, buste droit. Tire la corde vers ton front en écartant les mains, coudes hauts, et serre les omoplates 1 seconde. Reviens lentement. Charge légère : c'est la posture qui travaille.", w) },
      ],
    }, id),
    circuit(id(), {
      rounds: n, restBetweenRounds: 60, intervalMode: true,
      exercises: [
        hiit("Burpees", {},
          `CARDIO — CIRCUIT HIIT (${n} tours) : ${t} s d'effort / ${r} s de récupération sur chaque exercice, 1 min de repos entre les tours. Effort à 8/10 : tu dois finir tous les tours.\n\nVersion pour ton dos : mains au sol (ou sur un banc), recule les pieds UN PAR UN en planche, pas de pompe, ramène les pieds un par un, relève-toi et tends les bras au-dessus de la tête. Dos plat quand tu poses les mains : plie les genoux, ne t'enroule pas. Si ton dos est en forme et que tu te sens à l'aise, tu peux sauter les pieds en arrière et ajouter un petit saut en haut.`),
        hiit("Fentes arrière alternées rapides", {},
          "Poids du corps. Recule une jambe, genou arrière qui frôle le sol, reviens et change de jambe le plus vite possible en gardant le buste droit. Genou avant dans l'axe du pied."),
        hiit("Shadow boxing (mini-haltères)", { weightType: "haltères", weight: "1-2 kg", equipment: "2 petits haltères (1-2 kg)" },
          "Un petit haltère dans chaque main, garde haute, pieds décalés, genoux souples. Enchaîne directs et crochets le plus vite possible en tournant le buste ET les pieds avec chaque coup (le dos ne se tord pas seul). Ventre serré, souffle à chaque coup."),
        hiit("Squat sumo haltère", { weightType: "haltères", equipment: "1 haltère moyen" },
          "Pieds écartés, pointes vers l'extérieur, un haltère tenu à deux mains entre les jambes, bras tendus. Descends en gardant le buste droit et les genoux vers l'extérieur, remonte en serrant les fesses. Rythme rapide mais contrôlé."),
        hiit("Farmer carry rapide", { weightType: "haltères", equipment: "2 haltères lourds" },
          "Un haltère lourd dans chaque main, bras tendus. Marche vite (sans courir) en allers-retours sur 10-15 m, épaules basses, buste droit, ventre serré. Tout ton corps travaille pour rester gainé."),
      ],
    }, id),
    retourAuCalme(id()),
  ];
};

// ════════════════════════════════════════════════════════════════════════════
// SÉANCE 3 — Full body + sprints rameur
// ════════════════════════════════════════════════════════════════════════════
// Sprints rameur en EMOM : distance fixe au début de chaque minute.
const ROW = [
  { min: 8, m: 100 },
  { min: 10, m: 100 },
  { min: 10, m: 125 },
  { min: 12, m: 125 },
];
const s3 = (w, id) => {
  return [
    warmup(id(), [
      { name: "Vélo (échauffement)", reps: "3 min", note: "Allure progressive." },
      ...PREPA_DOS,
    ], id),
    ex(id(), w, {
      name: "Step-up haltères", sets: 3, reps: P("10 / jambe", "10 / jambe", "12 / jambe", "12 / jambe")(w), rest: 75,
      weightType: "haltères", equipment: "Box ou banc (hauteur genou), haltères",
      note: "MUSCU 1/3. Box à hauteur de genou environ, un haltère dans chaque main. Pose TOUT le pied sur la box, penche un peu le buste en avant et monte en poussant dans le talon : c'est la jambe du haut qui fait le travail, la jambe du bas ne pousse pas. Redescends lentement en 2-3 secondes. Fais toutes les répétitions d'une jambe, puis l'autre.",
    }),
    circuit(id(), {
      rounds: 3, restBetweenRounds: 75,
      exercises: [
        { name: "Chest press à la machine", reps: "10-12", weightType: "machine", equipment: "Machine chest press",
          note: withCharge("MUSCU 2/3 — SUPERSET : enchaîne avec le rowing assis, puis 1 min 15 de repos.\n\nSiège réglé pour que les poignées soient au niveau du milieu de la poitrine. Dos collé au dossier, omoplates serrées. Pousse sans verrouiller les coudes, reviens en 2 secondes.", w) },
        { name: "Rowing assis à la machine", reps: "10-12", weightType: "machine", equipment: "Machine rowing assis (appui poitrine)",
          note: withCharge("Poitrine calée contre l'appui : ton dos ne porte rien. Tire les poignées vers toi en serrant les omoplates, coudes près du corps, tiens 1 seconde, reviens lentement.", w) },
      ],
    }, id),
    circuit(id(), {
      rounds: 3, restBetweenRounds: 75,
      exercises: [
        { name: "Hip thrust barre", reps: "10-12", weightType: "barre", equipment: "Barre, disques, banc, mousse",
      technique: P("", "", "Serrage 2 s en haut", "Serrage 2 s en haut")(w),
      note: withCharge("MUSCU 3/3 — BISET : enchaîne avec l'abduction, puis 1 min 15 de repos.\n\nLe bas des omoplates sur le bord du banc, mousse sur la barre, tibias verticaux en haut. Menton rentré, monte jusqu'à l'alignement épaules-hanches-genoux et serre les fesses. Côtes basses : ne te cambre pas pour monter plus haut." + (w >= 2 ? "\n\nCette semaine : tiens 2 secondes en haut en serrant fort." : ""), w) },
        { name: "Abduction assise à la machine", reps: P("15-20", "15-20", "20", "20 + 10 partielles")(w), weightType: "machine", equipment: "Machine abduction (ou mini-band)",
          note: withCharge("Buste légèrement penché vers l'avant, dos plat, mains sur la machine. Écarte les genoux en poussant avec le côté des fesses, tiens 1 seconde, reviens lentement sans laisser les charges se toucher. Pas de machine ? Assise sur un banc, mini-band au-dessus des genoux, même mouvement." + (w === 3 ? "\n\nCette semaine : après les 20, enchaîne 10 petites ouvertures rapides en haut du mouvement, sans revenir." : ""), w) },
      ],
    }, id),
    ex(id(), w, {
      name: "Rameur (sprint)", sets: ROW[w].min, reps: `${ROW[w].m} m — toutes les minutes`, rest: 0, charged: false,
      technique: "EMOM", weightType: "poids du corps", equipment: "Rameur",
      note: `CARDIO — SPRINTS RAMEUR EN EMOM (${ROW[w].min} min). EMOM = « chaque minute, à la minute » : au top de chaque minute, tu rames ${ROW[w].m} m le plus vite possible, puis tu récupères le temps qu'il reste dans la minute. Plus tu vas vite, plus tu te reposes. Commence par 2 min de rameur tranquille pour régler ton geste.\n\nObjectif : noter ton temps sur chaque sprint et garder le même du premier au dernier. Si tu ne finis plus les ${ROW[w].m} m en moins de 40 s, arrête les sprints et finis les minutes restantes au vélo.\n\nTon dos : la force vient des JAMBES. Ordre à l'aller : jambes → buste (légèrement en arrière) → bras ; au retour : bras → buste → jambes. Dos droit et gainé tout le long, tu ne t'enroules jamais vers l'avant au retour. Résistance (damper) sur 4-5, pas plus. Si ton bas du dos tire : fais les sprints au vélo (20 s à fond / 40 s tranquille).`,
    }),
    retourAuCalme(id()),
  ];
};

// ── Assemblage ───────────────────────────────────────────────────────────────
const SESSIONS = [
  { title: "Séance 1 — Bas du corps + HIIT vélo", build: s1,
    intro: "En salle, ~60 min. Musculation des fessiers et des jambes (dont un triset qui brûle), puis un HIIT sur le vélo. Laisse au moins 48 h avant la séance 3." },
  { title: "Séance 2 — Haut du corps + circuit HIIT", build: s2,
    intro: "En salle, ~60 min. 3 exercices pour le dos, les épaules et les abdos, puis un circuit HIIT de 5 exercices (burpees, fentes, boxe, squat sumo, farmer carry)." },
  { title: "Séance 3 — Full body + sprints rameur", build: s3,
    intro: "En salle, ~60 min. Full body avec un superset aux machines et un biset fessiers (hip thrust + abduction), puis des sprints au rameur toutes les minutes (EMOM)." },
];

const workouts = [];
for (let w = 0; w < WEEKS; w++) {
  SESSIONS.forEach((s, i) => {
    const id = makeIdGen(`b3s${w + 1}d${i + 1}`);
    workouts.push(makeWorkout({
      name: `Wanissa · S${w + 1} · ${s.title}`,
      description: desc(w, s.intro),
      blocks: s.build(w, id),
    }));
  });
}

// Fiches médiathèque nouvelles sur ce bloc (l'import ignore celles qui existent déjà).
const CATALOGUE = [
  { nom: "Fentes bulgares aux haltères", categorie: "Musculation avec charges",
    positionnement: "Dos à un banc, dessus du pied arrière posé dessus, un haltère dans chaque main, pied avant assez loin devant.",
    execution: "Descendre en 3 s en pliant le genou avant, buste légèrement penché en avant, puis remonter en poussant dans le talon avant.",
    respiration: "Inspirer en descendant, expirer en remontant.",
    vigilance: "Genou avant au-dessus de la cheville et dans l'axe du pied. Bassin de face. Une main sur un support si l'équilibre manque." },
  { nom: "RDL unilatéral haltère", categorie: "Musculation avec charges",
    positionnement: "Debout sur une jambe, genou légèrement fléchi, haltère dans la main opposée, l'autre main sur un support.",
    execution: "Pencher le buste en avant en reculant la jambe libre, dos plat, jusqu'à l'étirement de l'ischio, puis remonter en poussant la hanche vers l'avant.",
    respiration: "Inspirer en descendant, expirer en remontant.",
    vigilance: "Dos plat, bassin horizontal (il ne s'ouvre pas). Charge modérée, 2 répétitions en réserve." },
  { nom: "Marche latérale élastique (band walk)", categorie: "Poids du corps",
    positionnement: "Mini-band au-dessus des genoux ou aux chevilles, demi-flexion, buste droit.",
    execution: "Petits pas latéraux en gardant l'élastique tendu, puis revenir dans l'autre sens.",
    respiration: "Respiration régulière.",
    vigilance: "Les pieds ne se touchent pas, les genoux ne rentrent pas vers l'intérieur." },
  { nom: "Tractions assistées (machine)", categorie: "Machines guidées (salle de sport)",
    positionnement: "Genoux sur la plateforme, prise un peu plus large que les épaules ou prise neutre.",
    execution: "Abaisser les épaules, tirer jusqu'au menton au-dessus de la barre, redescendre en 3 s.",
    respiration: "Expirer en tirant.",
    vigilance: "Pas de balancement. Ventre gainé, pas de cambrure." },
  { nom: "Bear plank + touches d'épaules", categorie: "Poids du corps",
    positionnement: "À quatre pattes, genoux décollés de 2-3 cm, dos plat.",
    execution: "Toucher l'épaule opposée avec une main, reposer, alterner.",
    respiration: "Respiration régulière, ventre rentré.",
    vigilance: "Le bassin ne bascule pas d'un côté à l'autre." },
  { nom: "Rowing haltère 1 bras (appui sur banc)", categorie: "Musculation avec charges",
    positionnement: "Une main et le genou du même côté sur le banc, l'autre pied au sol, dos plat.",
    execution: "Tirer l'haltère vers la hanche, coude près du corps, puis redescendre lentement.",
    respiration: "Expirer en tirant.",
    vigilance: "Le buste ne tourne pas. Le banc porte le poids du buste." },
  { nom: "Step-up haltères", categorie: "Musculation avec charges",
    positionnement: "Face à une box à hauteur de genou, un haltère dans chaque main.",
    execution: "Poser tout le pied sur la box, monter en poussant dans le talon, redescendre lentement en 2-3 s.",
    respiration: "Expirer en montant.",
    vigilance: "La jambe du bas ne pousse pas. Genou dans l'axe du pied." },
  { nom: "Hip thrust barre", categorie: "Musculation avec charges",
    positionnement: "Bas des omoplates sur le bord d'un banc, barre avec mousse sur les hanches, pieds à plat.",
    execution: "Monter le bassin jusqu'à l'alignement épaules-hanches-genoux en serrant les fessiers, puis redescendre.",
    respiration: "Expirer en montant.",
    vigilance: "Menton rentré, côtes basses : pas de cambrure en haut. Tibias verticaux en position haute." },
  { nom: "Pont fessier unilatéral", categorie: "Poids du corps",
    positionnement: "Sur le dos, un pied à plat près des fesses, l'autre jambe tendue en l'air.",
    execution: "Monter le bassin en poussant dans le talon, serrer la fesse 1 s en haut, redescendre lentement.",
    respiration: "Expirer en montant.",
    vigilance: "Le bassin reste horizontal, côtes basses, pas de cambrure." },
  { nom: "Rameur (sprint)", categorie: "Fonctionnel",
    positionnement: "Assise sur le rameur, pieds sanglés, damper (résistance) sur 4-5.",
    execution: "Aller : jambes, puis buste légèrement en arrière, puis bras. Retour : bras, puis buste, puis jambes. Sprints courts (100-125 m) en EMOM.",
    respiration: "Expirer à la poussée.",
    vigilance: "La force vient des jambes. Dos droit et gainé, jamais enroulé vers l'avant au retour. Si le bas du dos tire : passer au vélo." },
  { nom: "Burpees", categorie: "Fonctionnel",
    positionnement: "Debout, pieds largeur de hanches.",
    execution: "Mains au sol (ou sur un banc), reculer les pieds un par un en planche, les ramener un par un, se relever bras tendus au-dessus de la tête. Version complète : pieds sautés et petit saut en haut.",
    respiration: "Respiration libre et rapide.",
    vigilance: "Plier les genoux pour poser les mains, dos plat. Version step-back sans saut en cas de fragilité du dos." },
  { nom: "Fentes arrière alternées rapides", categorie: "Poids du corps",
    positionnement: "Debout, pieds largeur de hanches, buste droit.",
    execution: "Reculer une jambe jusqu'à ce que le genou frôle le sol, revenir, alterner rapidement.",
    respiration: "Respiration libre.",
    vigilance: "Genou avant dans l'axe du pied, buste droit." },
  { nom: "Shadow boxing (mini-haltères)", categorie: "Fonctionnel",
    positionnement: "Pieds décalés, genoux souples, garde haute, un haltère de 1-2 kg dans chaque main.",
    execution: "Enchaîner directs et crochets rapidement en tournant buste et pieds ensemble.",
    respiration: "Souffler à chaque coup.",
    vigilance: "Le dos ne se tord pas seul : la rotation part des pieds et des hanches. Ventre gainé." },
  { nom: "Squat sumo haltère", categorie: "Musculation avec charges",
    positionnement: "Pieds écartés, pointes vers l'extérieur, un haltère tenu à deux mains entre les jambes.",
    execution: "Descendre buste droit, genoux vers l'extérieur, remonter en serrant les fessiers.",
    respiration: "Inspirer en descendant, expirer en remontant.",
    vigilance: "Buste droit, genoux dans l'axe des pieds." },
  { nom: "Farmer carry rapide", categorie: "Fonctionnel",
    positionnement: "Debout, un haltère lourd dans chaque main, bras tendus.",
    execution: "Marcher vite en allers-retours sur 10-15 m.",
    respiration: "Respiration régulière.",
    vigilance: "Épaules basses, buste droit, ventre serré. On marche, on ne court pas." },
  { nom: "Vélo (sprint)", categorie: "Fonctionnel",
    positionnement: "Assise sur le vélo, résistance moyenne à forte.",
    execution: "Pédaler le plus vite possible pendant le temps d'effort, puis tout doucement pendant la récupération.",
    respiration: "Respiration libre et rapide.",
    vigilance: "Rester assise, buste droit, ventre gainé." },
];

const program = {
  version: 1,
  program_name: "Wanissa — Muscu & cardio (Bloc 3, S1 à S4)",
  client: "Wanissa",
  assign: true,
  archive_existing_named: false,
  catalogue_category_default: "Musculation avec charges",
  catalogue: CATALOGUE,
  workouts,
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(program, null, 1));
console.log(`✓ ${OUT} — ${workouts.length} séances`);
