"use strict";

const referenceVoicings = {
  "Cmaj7": [48, 59, 64, 67], "D/C": [48, 57, 62, 66], "G/C": [48, 59, 62, 67],
  "Dm7": [50, 57, 60, 65], "G7": [43, 59, 62, 65], "C": [48, 60, 64, 67],
  "B♭": [46, 58, 62, 65], "F": [41, 57, 60, 65], "Fm": [41, 56, 60, 65],
  "Cm7": [48, 58, 63, 67], "D♭": [49, 56, 61, 65], "B♭m": [46, 58, 61, 65],
  "Cø7": [48, 58, 63, 66]
};

const parallelModes = [
  {
    name: "Lydian", scale: "C D E F♯ G A B", formula: "1 2 3 ♯4 5 6 7",
    chords: ["Cmaj7", "D/C", "G/C", "Cmaj7"], roman: "Imaj7 · II/C · V/C · Imaj7",
    ear: "Keep C in the bass. D major above it introduces F♯, the raised fourth. As D/C moves to G/C, hear F♯ rise to G while the bass holds still."
  }, {
    name: "Ionian", scale: "C D E F G A B", formula: "1 2 3 4 5 6 7",
    chords: ["Cmaj7", "Dm7", "G7", "Cmaj7"], roman: "Imaj7 · ii7 · V7 · Imaj7",
    ear: "The major-scale reference. G7 contains B and F, a tritone. On a keyboard, resolve B up to C and F down to E to hear why V7 brings you home."
  }, {
    name: "Mixolydian", scale: "C D E F G A B♭", formula: "1 2 3 4 5 6 ♭7",
    chords: ["C", "B♭", "F", "C"], roman: "I · ♭VII · IV · I",
    ear: "The C chord keeps its major third. Lowering B to B♭ gives you a whole major triad on ♭VII. F then brings you back to C by the plagal route."
  }, {
    name: "Dorian", scale: "C D E♭ F G A B♭", formula: "1 2 ♭3 4 5 6 ♭7",
    chords: ["Cm7", "F", "B♭", "Cm7"], roman: "i7 · IV · ♭VII · i7",
    ear: "E♭ establishes a minor tonic. Listen to the A natural in F major. That major sixth above C is the one note to change when you play the Aeolian example."
  }, {
    name: "Aeolian", scale: "C D E♭ F G A♭ B♭", formula: "1 2 ♭3 4 5 ♭6 ♭7",
    chords: ["Cm7", "Fm", "B♭", "Cm7"], roman: "i7 · iv · ♭VII · i7",
    ear: "This is natural minor. The bass follows the same path as in Dorian. A♭ turns the second chord into F minor. Compare how that inner voice changes the whole loop."
  }, {
    name: "Phrygian", scale: "C D♭ E♭ F G A♭ B♭", formula: "1 ♭2 ♭3 4 5 ♭6 ♭7",
    chords: ["Cm7", "D♭", "B♭m", "Cm7"], roman: "i7 · ♭II · ♭vii · i7",
    ear: "D♭ sits a semitone above home. It arrives as the root of D♭ major and stays as the third of B♭ minor. Try singing D♭ down to C as the loop returns."
  }, {
    name: "Locrian", scale: "C D♭ E♭ F G♭ A♭ B♭", formula: "1 ♭2 ♭3 4 ♭5 ♭6 ♭7",
    chords: ["Cø7", "D♭", "B♭m", "Cø7"], roman: "iø7 · ♭II · ♭vii · iø7",
    ear: "Play Phrygian first. Lower just the G in Cm7 to G♭ and the home chord becomes half-diminished. Hold a low C as you play along to keep that unsettled chord at the center."
  }
];

const naturalPC = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
function pitchClass(note) {
  const accidental = note[1];
  return (naturalPC[note[0]] + (accidental === "♯" || accidental === "#" ? 1 :
    accidental === "♭" || accidental === "b" ? -1 : 0) + 12) % 12;
}
for (const mode of parallelModes) mode.pitches = mode.scale.split(" ").map(pitchClass);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function hearButton(label, description, notes, duration = 1.6) {
  const button = element("button", "audition", label);
  button.type = "button";
  button.setAttribute("aria-label", description);
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => audition(button, notes, duration));
  return button;
}

function renderModes() {
  const families = [
    ["Major tonic", "C · E · G", parallelModes.slice(0, 3)],
    ["Minor tonic", "C · E♭ · G", parallelModes.slice(3, 6)],
    ["Diminished tonic", "C · E♭ · G♭", parallelModes.slice(6)]
  ];
  const guide = document.querySelector("#mode-families");
  for (const [family, triad, modes] of families) {
    const group = element("section", "mode-family");
    const heading = element("h3", "family-name", family);
    heading.append(element("span", "triad", triad));
    group.append(heading);
    for (const mode of modes) {
      const row = element("article", "mode-row");
      const identity = element("div", "mode-id");
      identity.append(element("h4", "", mode.name), element("p", "scale-spelling", mode.scale),
        element("p", "degree-formula", mode.formula));
      const harmony = element("div", "mode-harmony");
      harmony.append(element("p", "changes", mode.chords.join(" · ")), element("p", "roman", mode.roman),
        element("p", "ear", mode.ear));
      const controls = element("div", "auditions");
      controls.append(
        hearButton("▶ Scale", "Play C " + mode.name + " scale", [...mode.pitches, 12].map(pc => [60 + pc]), .31),
        hearButton("▶ Chords", "Play C " + mode.name + " chords", mode.chords.map(c => referenceVoicings[c]))
      );
      harmony.append(controls);
      row.append(identity, harmony);
      group.append(row);
    }
    guide.append(group);
  }
}

// These listening notes refer specifically to the four-chord outputs from seed 37.
const seedNotes = {
  any: ["B natural in Cmaj7 and F natural in the F chord locate the Ionian collection.",
    "All seven notes of C Aeolian occur. E♭ major is also a plausible home here, especially since the bass never lands on C."],
  dreamy: ["D major supplies F♯. Returning directly to Cadd9 keeps II from acting as a dominant that resolves to G.",
    "F major supplies A natural against the E♭ of Cm. Taken together the four chords spell all seven notes of C Dorian."],
  tense: ["E°7 moves up a semitone to Fmaj7, a leading-tone diminished seventh resolving to IV. The tension comes from that motion as well as the chord itself.",
    "B♭ major contains D natural. The next chord is D♭ major. You hear a Phrygian ♭II alongside a note outside C Phrygian."],
  jazz: ["C7 moving to Fm gives C a second role as the dominant of iv. Listen for E rising to F against the falling B♭–A♭.",
    "Sevenths color the first and third chords while the pitches stay inside C natural minor."],
  uplifting: ["D and Em bring F♯ and B into the loop. All seven notes fit C Lydian, though the opening G–D can also suggest G major.",
    "The G major chord supplies B natural. Its pull toward Cm is familiar from tonal minor."],
  melancholic: ["F major brings F natural and E major brings G♯. Try hearing E as the dominant that leads back to Am at the repeat.",
    "Fm and A♭ both emphasize the lowered sixth of C. The chords leave the second scale degree open."],
  romantic: ["Dm7–G–C closes with ii7–V–I. The G chord’s B natural leads into C.",
    "Fm–B♭–E♭ can also be heard as ii–V–I in the relative major. Sing C across that cadence and then try E♭."],
  nostalgic: ["E is a common tone in Am, C and G6. The progression leaves the fourth scale degree unspecified.",
    "G7 supplies the B natural that resolves upward when Cm returns; Fm and A♭ retain the lowered sixth."],
  epic: ["These major triads belong to the C natural-minor collection even though the input requested major. B♭ frames the phrase at both ends.",
    "A♭ and B♭ give you ♭VI and ♭VII around Cm. E♭ major offers the relative-major sonority."],
  aggressive: ["Every chord is a power chord. The bare fifths share the white-key collection, while the descending A–G–F–E bass can suggest A minor.",
    "The same mood setting yields full triads here. F minor and A♭ bring out A♭ as a color tone."]
};

const studyMoods = Object.keys(seedNotes);
const studyForm = document.querySelector("#compare-form");
const modelGrid = document.querySelector("#model-examples");
const compareStatus = document.querySelector("#compare-status");

function readChord(symbol, tonic = "C") {
  const [, root, quality] = /^([A-G][b#]?)(.*)$/.exec(symbol);
  const pc = (pitchClass(root) - pitchClass(tonic) + 12) % 12;
  // Use flat-side degree names for borrowed chords in C, and ♯iv for a raised diminished fourth.
  const raisedFourth = pc === 6 && quality.startsWith("dim");
  const note = tonic !== "C" ? chordName(root) : raisedFourth ? "F♯" : ["C","D♭","D","E♭","E","F","G♭","G","A♭","A","B♭","B"][pc];
  let numeral = raisedFourth ? "♯IV" : ["I","♭II","II","♭III","III","IV","♭V","V","♭VI","VI","♭VII","VII"][pc];
  const minor = quality.startsWith("dim") || (quality.startsWith("m") && !quality.startsWith("maj"));
  if (minor) numeral = numeral.toLowerCase();
  const pretty = quality.replace("m7b5","ø7").replace("dim","°").replace("aug","+").replace("b9","♭9").replace("#9","♯9");
  const suffix = minor && pretty.startsWith("m") ? pretty.slice(1) : pretty;
  return {name: note + pretty, roman: numeral + suffix};
}

const lessonResult = document.querySelector("#lesson-result");
const lessonStatus = document.querySelector("#lesson-status");
const lessonHear = document.querySelector("#hear-lesson");
const lessonStudio = document.querySelector("#lesson-studio");
let lessonSeed = 37, lessonRequest = 0, lessonVoicings;

async function loadLesson() {
  const request = ++lessonRequest;
  const params = new URLSearchParams(new FormData(lessonForm));
  params.set("seed", lessonSeed);
  if (studyAudio?.button === lessonHear) stopStudy();
  lessonHear.disabled = true;
  lessonStudio.hidden = true;
  lessonResult.replaceChildren();
  lessonStatus.textContent = "Generating…";
  try {
    const response = await fetch("./generate?" + params);
    if (!response.ok) throw new Error("Phrase unavailable");
    const sample = await response.json();
    if (request !== lessonRequest) return;
    lessonVoicings = sample.voicings;
    for (const symbol of sample.chords) {
      const {name, roman} = readChord(symbol, params.get("key"));
      const bar = element("li", "lesson-bar");
      bar.append(element("strong", "", name), element("span", "roman", roman));
      lessonResult.append(bar);
    }
    lessonStatus.textContent = "Seed " + sample.seed;
    lessonHear.disabled = false;
    lessonStudio.href = "?" + params + "#player";
    lessonStudio.hidden = false;
  } catch {
    if (request === lessonRequest) lessonStatus.textContent = "Couldn’t load this phrase. Try a new draw.";
  }
}
lessonForm.addEventListener("change", loadLesson);
lessonForm.addEventListener("submit", event => {
  event.preventDefault();
  lessonSeed = crypto.getRandomValues(new Uint32Array(1))[0];
  loadLesson();
});
lessonHear.addEventListener("click", () => audition(lessonHear, lessonVoicings, 1.6));

function renderSample(sample, mode, mood) {
  const card = element("article", "sample");
  const chords = sample.chords.map(symbol => readChord(symbol));
  const pcs = new Set(sample.voicings.flat().map(n => n % 12));
  const fits = parallelModes.filter(m => [...pcs].every(pc => m.pitches.includes(pc)));
  card.append(element("h4", "input-label", "C " + mode + " input"),
    element("p", "changes", chords.map(c => c.name).join(" · ")),
    element("p", "roman", chords.map(c => c.roman).join(" · ")),
    element("p", "scale-fit", fits.length ? "Scale fit · " + fits.map(m => m.name).join(" / ") : "Mixed · no single C mode"));
  if (sample.seed === 37) card.append(element("p", "ear", seedNotes[mood][mode === "major" ? 0 : 1]));
  card.append(hearButton("▶ Hear phrase", "Play " + mood + " C " + mode + " model output", sample.voicings));
  return card;
}

const sampleCache = new Map();
async function matchedPair(mood, seed) {
  const key = mood + ":" + seed;
  if (sampleCache.has(key)) return sampleCache.get(key);
  const pair = await Promise.all(["major","minor"].map(async mode => {
    const params = new URLSearchParams({key:"C", mode, mood, genre:"any", length:"4", seed:String(seed)});
    const response = await fetch("./generate?" + params);
    if (!response.ok) throw new Error("Could not generate comparison");
    return response.json();
  }));
  if (sampleCache.size >= 100) sampleCache.clear();
  sampleCache.set(key, pair);
  return pair;
}

async function compare() {
  const seed = studyForm.elements.namedItem("seed").valueAsNumber;
  const moods = studyForm.elements.namedItem("scope").value === "all" ? studyMoods : studyMoods.slice(0, 4);
  const controls = [...studyForm.elements];
  controls.forEach(c => c.disabled = true);
  compareStatus.textContent = "Generating matched phrases…";
  const view = document.createDocumentFragment();
  try {
    for (const mood of moods) {
      const [major, minor] = await matchedPair(mood, seed);
      const row = element("section", "comparison-row");
      row.append(element("h3", "mood-title", mood === "any" ? "Any mood" : mood),
        renderSample(major, "major", mood), renderSample(minor, "minor", mood));
      view.append(row);
    }
    if (studyAudio && modelGrid.contains(studyAudio.button)) stopStudy();
    modelGrid.replaceChildren(view);
    compareStatus.textContent = moods.length * 2 + " phrases · C tonic requested · seed " + seed;
  } catch {
    compareStatus.textContent = "Couldn’t load this comparison. Press Compare to retry.";
  } finally {
    controls.forEach(c => c.disabled = false);
  }
}

studyForm.addEventListener("submit", event => {
  event.preventDefault();
  compare();
});
document.querySelector("#new-seed").addEventListener("click", () => {
  studyForm.elements.namedItem("seed").value = crypto.getRandomValues(new Uint32Array(1))[0];
  compare();
});
