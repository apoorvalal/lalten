"use strict";

const tempoInput = document.querySelector("#tempo");
const textureInput = document.querySelector("#texture");
const voicingInput = document.querySelector("#voicing");
const bassOctave = document.querySelector("#bass-octave");
const topOctave = document.querySelector("#top-octave");
const roomInput = document.querySelector("#reverb");
const phaseInput = document.querySelector("#reich");
const mixInput = document.querySelector("#mix");
let chosenTempo = null;
let voices = [], arpeggios = [];
const impulses = new Map();

function validTempo(value) {
  return Number.isInteger(Number(value)) && Number(value) >= 20 && Number(value) <= 180;
}
function currentBpm() {
  return validTempo(tempoInput.value) ? Number(tempoInput.value) : chosenTempo ?? phrase?.bpm ?? 30;
}
function applyVoicing(notes) {
  const [bass, ...upper] = notes;
  let result = [...notes];
  if (voicingInput.value === "close") {
    result = [...new Set(notes.map(n => bass + (n - bass) % 12))].sort((a,b) => a-b);
    if (result.length === 1 && notes.length > 1) result.push(bass + 12);
  } else if (voicingInput.value === "open") {
    result = [bass, ...upper.map((n,i) => n + (i % 2 === 0 ? 12 : 0))].sort((a,b) => a-b);
  }
  if (bassOctave.checked) result.unshift(bass - 12);
  if (topOctave.checked) result.push(result[result.length - 1] + 12);
  return [...new Set(result)];
}
function setVoices() {
  voices = phrase.voicings.map(applyVoicing);
  arpeggios = voices.map(arpBar);
}
function restoreSound(params) {
  clickTrack.checked = params.get("click") === "1";
  const bpm = params.get("bpm");
  if (validTempo(bpm)) chosenTempo = Number(bpm);
  for (const [name, input] of [["voicing", voicingInput], ["texture", textureInput]]) {
    if ([...input.options].some(o => o.value === params.get(name))) input.value = params.get(name);
  }
  bassOctave.checked = params.get("bass") === "1";
  topOctave.checked = params.get("top") === "1";
  for (const [name, input] of [["reverb", roomInput], ["reich", phaseInput]]) {
    if (params.has(name) && Number.isFinite(Number(params.get(name)))) input.value = params.get(name);
  }
  const mix = params.get("mix");
  const hasMix = mix !== null && mix.trim() !== "" && Number.isFinite(Number(mix));
  if (!params.has("texture") && (hasMix || Number(phaseInput.value) > 0)) textureInput.value = "arps";
  if (hasMix) mixInput.value = mix;
  // Older links explicitly requesting arps predate the pad layer.
  else if (textureInput.value === "arps") mixInput.value = "100";
  updateSoundLabels();
}
function updateSoundLabels() {
  document.querySelector("#room-value").value = roomInput.value + "%";
  for (const input of [phaseInput, mixInput]) {
    const dial = input.closest("label").querySelector(".phase-dial");
    dial.style.setProperty("--angle", (Number(input.value) / Number(input.max) * 270 - 135) + "deg");
  }
  const arps = Number(mixInput.value);
  const balance = (100 - arps) + "% pad, " + arps + "% arps";
  mixInput.setAttribute("aria-valuetext", balance);
  document.querySelector("#mix-value").value = (100 - arps) + " / " + arps;
  document.querySelector("#phase-value").value = "+" + Number(phaseInput.value).toFixed(2) + "%";
}
function arpBar(notes) {
  return Array.from({length:8}, (_, step) => notes[step % notes.length]);
}
function layerLevels() {
  const mix = textureInput.value === "arps" ? Number(mixInput.value) / 100 : 0;
  const angle = mix * Math.PI / 2;
  return {pad: mix === 1 ? 0 : Math.cos(angle), arps: Math.sin(angle)};
}
function notePattern(bars, separator, width) {
  const lines = [];
  for (let i = 0; i < bars.length; i += width) {
    const notes = bars.slice(i, i + width).map(bar => "[" + bar.join(separator) + "]");
    lines.push("  " + notes.join(" "));
  }
  return 'note(`<\n' + lines.join("\n") + '\n>`)';
}
function exportScore() {
  const bpm = currentBpm(), room = Number(roomInput.value) / 100;
  const levels = layerLevels();
  const width = phrase.section_bars || voices.length;
  const code = ["// RoboEno | " + phrase.chords.length + " bars | seed " + phrase.seed];
  for (let bar = 0; bar < voices.length; bar += width) {
    const label = phrase.form?.[bar / width] || "Phrase";
    code.push("// " + label + " | " + phrase.chords.slice(bar,bar+width).join(" | "));
  }
  code.push("setcpm(" + bpm + " / 4)");
  const layers = [];
  if (levels.pad > 0) {
    code.push("const pad = " + notePattern(voices, ",", width),
      '  .s("triangle").attack(.55).release(1.4).lpf(sine.range(450, 1400).slow(7))',
      `  .gain(${(.23 * levels.pad).toFixed(5)}).room(${room})`);
    layers.push("pad");
  }
  if (levels.arps > 0) {
    code.push("const arp = " + notePattern(arpeggios, " ", width),
      '  .s("triangle").attack(.012).decay(.15).sustain(.25).release(.18)',
      `  .gain(${(.16 * levels.arps).toFixed(5)}).room(${room})`);
    const ratio = (1 + Number(phaseInput.value)/100).toFixed(4);
    layers.push("arp.pan(.3)", "arp.fast(" + ratio + ").pan(.7)");
  }
  code.push("stack(" + layers.join(", ") + ")");
  return code.join("\n");
}

function refreshSound(changed) {
  updateSoundLabels();
  if (!phrase) return;
  if ([voicingInput, bassOctave, topOctave].includes(changed)) {
    setVoices();
    score.querySelectorAll(".roll").forEach((roll, i) => drawRoll(roll, voices[i]));
  }
  updateTrackLinks();
  refreshScreenLoop();
}
tempoInput.addEventListener("input", () => {
  if (!validTempo(tempoInput.value)) return;
  chosenTempo = Number(tempoInput.value);
  refreshSound(tempoInput);
});
tempoInput.addEventListener("change", () => {
  if (!validTempo(tempoInput.value)) tempoInput.value = chosenTempo ?? phrase?.bpm ?? 30;
  refreshSound(tempoInput);
});
for (const input of [voicingInput, textureInput, bassOctave, topOctave, roomInput, phaseInput, mixInput]) {
  input.addEventListener("input", () => {
    if (input === phaseInput || input === mixInput) textureInput.value = "arps";
    if (input === textureInput || input === phaseInput || input === mixInput) playback?.setMix();
    if (input === roomInput) playback?.setRoom();
    refreshSound(input);
  });
}

for (const input of [phaseInput, mixInput]) {
  const dial = input.closest("label").querySelector(".phase-dial");
  dial.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    const {clientX, clientY, pointerId} = event;
    const initial = Number(input.value);
    input.focus({preventScroll:true});
    dial.setPointerCapture(pointerId);
    function move(e) {
      if (e.pointerId !== pointerId) return;
      input.value = initial + (e.clientX-clientX + clientY-e.clientY) * Number(input.max) / 180;
      input.dispatchEvent(new Event("input"));
    }
    function done(e) {
      if (e.pointerId !== pointerId) return;
      dial.removeEventListener("pointermove", move);
      dial.removeEventListener("lostpointercapture", done);
    }
    dial.addEventListener("pointermove", move);
    dial.addEventListener("lostpointercapture", done);
  });
}

function reverbImpulse(context) {
  if (impulses.has(context.sampleRate)) return impulses.get(context.sampleRate);
  const length = Math.round(context.sampleRate * 2.6);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel=0; channel<2; channel++) {
    const samples = impulse.getChannelData(channel);
    for (let i=0; i<length; i++) samples[i] = (Math.random()*2-1) * (1-i/length)**3;
  }
  impulses.set(context.sampleRate, impulse);
  return impulse;
}
function heldChord(notes, time, destination) {
  const context = destination.context;
  const gain = context.createGain(), filter = context.createBiquadFilter();
  filter.frequency.setValueAtTime(700, time);
  filter.frequency.linearRampToValueAtTime(1350, time + 1.2);
  filter.connect(gain).connect(destination);
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(.37 / notes.length, time + .55);
  const oscillators = notes.map(n => {
    const osc = context.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = 440 * 2 ** ((n - 69)/12);
    osc.connect(filter); osc.start(time);
    return osc;
  });
  let remaining = notes.length;
  return end => {
    gain.gain.cancelScheduledValues(end);
    const level = Math.min(1, Math.max(0, (end-time)/.55)) * .37 / notes.length;
    gain.gain.linearRampToValueAtTime(level, end);
    gain.gain.setTargetAtTime(.00001, end, .24);
    for (const osc of oscillators) {
      osc.onended = () => { osc.disconnect(); if (--remaining === 0) { filter.disconnect(); gain.disconnect(); } };
      osc.stop(end + 1.4);
    }
  };
}
function pluck(note, time, length, destination) {
  const context = destination.context;
  const osc = context.createOscillator(), gain = context.createGain();
  osc.type = "triangle";
  osc.frequency.value = 440 * 2 ** ((note - 69)/12);
  gain.gain.setValueAtTime(.0001, time);
  gain.gain.exponentialRampToValueAtTime(.16, time + .012);
  gain.gain.exponentialRampToValueAtTime(.028, time + Math.min(.16, length * .65));
  gain.gain.exponentialRampToValueAtTime(.0001, time + length + .16);
  osc.connect(gain).connect(destination);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  osc.start(time); osc.stop(time + length + .18);
}

// Schedule a half-open interval of musical time. Fractional beats carry through
// tempo edits, bar lines and loop boundaries on both arpeggiator clocks.
function pulses(from, to, perBeat, visit) {
  for (let i = Math.ceil(from * perBeat - 1e-8); i < to * perBeat - 1e-8; i++) visit(i);
}
function scheduleArp(startBeat, duration, time, beatsPerSecond, destination, pattern = arpeggios) {
  pulses(startBeat, startBeat + duration, 2, step => {
    const barIndex = Math.floor(step / 8) % pattern.length;
    const bar = pattern.at(barIndex);
    const onset = time + (step / 2 - startBeat) / beatsPerSecond;
    pluck(bar.at(step % 8), onset, .5 / beatsPerSecond, destination);
  });
}
function createMix(output, levels, room) {
  const context = output.context;
  const music = context.createGain(), wet = context.createGain(), reverb = context.createConvolver();
  reverb.buffer = reverbImpulse(context);
  music.connect(output);
  music.connect(reverb).connect(wet).connect(output);
  const padBus = context.createGain(), arpBus = context.createGain();
  padBus.connect(music);
  arpBus.connect(music);
  padBus.gain.value = levels.pad;
  arpBus.gain.value = levels.arps;
  wet.gain.value = room;
  const pans = [-.4,.4].map(pan => {
    const node = context.createStereoPanner();
    node.pan.value = pan; node.connect(arpBus); return node;
  });
  return {music, wet, reverb, padBus, arpBus, pans};
}
function showPulse(pulse) {
  if (pulse < 0) { position.textContent = `Count-in ${pulse + 5} / 4`; return; }
  const bar = Math.floor(pulse / 4) % voices.length;
  const bars = phrase.form ? practiceBars : score.children;
  const previous = score.querySelector(".active");
  if (previous !== bars[bar]) {
    previous?.classList.remove("active");
    bars[bar].classList.add("active");
    if (phrase.form) showCue(bar);
  }
  const count = phrase.section_bars || voices.length;
  const section = phrase.form ? phrase.form[Math.floor(bar / count)] + " · " : "";
  position.textContent = `${section}bar ${bar % count + 1}/${count} · beat ${pulse % 4 + 1}/4`;
}
function startTransport(output) {
  const {music, wet, reverb, padBus, arpBus, pans} = createMix(output, layerLevels(), Number(roomInput.value)/100);
  function setMix() {
    const levels = layerLevels();
    padBus.gain.setTargetAtTime(levels.pad, audio.currentTime, .015);
    arpBus.gain.setTargetAtTime(levels.arps, audio.currentTime, .015);
  }
  function setRoom() { wet.gain.setTargetAtTime(Number(roomInput.value)/100, audio.currentTime, .035); }
  const origin = audio.currentTime + .045;
  let head = origin, beat = phrase.form ? -4 : 0, other = beat;
  let pending = [], release, lastPad = null, wasArps = false, previousPulse;
  let bps = currentBpm()/60;
  function silencePad(at) { if (release) release(at); release = null; lastPad = null; }
  function padAt(beat, time) {
    const notes = voices[Math.floor((beat + 1e-8) / 4) % voices.length];
    if (lastPad === notes) return;
    silencePad(time);
    release = heldChord(notes, time, padBus);
    lastPad = notes;
  }
  function tick() {
    const now = audio.currentTime;
    if (validTempo(tempoInput.value)) bps = Number(tempoInput.value)/60;
    const ratio = 1 + Number(phaseInput.value)/100;
    const arps = textureInput.value === "arps";
    if (head < now) {
      const gap = (now - head) * bps;
      const countIn = Math.min(gap, Math.max(0, -beat));
      other += countIn + (gap-countIn) * ratio;
      beat += gap; head = now;
    }
    const end = now + .1;
    const nextBeat = beat + (end-head) * bps;
    const timeOf = at => head + (at-beat)/bps;
    pending = pending.filter(s => s.end > now);
    if (end > head) {
      pending.push({start:head, end, beat, bps});
      pulses(beat,nextBeat,1,i => {
        if (i < 0 || clickTrack.checked) soundClick(timeOf(i), i % 4 === 0, output);
      });
      const first = Math.max(0,beat);
      if (!wasArps || ratio === 1) other = beat;
      if (first < nextBeat) {
        padAt(first, timeOf(first));
        pulses(first / 4, nextBeat / 4, 1, i => padAt(i * 4, timeOf(i * 4)));
        if (arps) {
          const otherStart = other + first-beat;
          const span = nextBeat - first, time = timeOf(first);
          scheduleArp(first, span, time, bps, pans[0]);
          scheduleArp(otherStart, span * ratio, time, bps * ratio, pans[1]);
        }
      }
      const intro = Math.min(nextBeat-beat,Math.max(0,-beat));
      other += intro + (nextBeat-beat-intro)*ratio;
      head = end; beat = nextBeat; wasArps = arps;
    }
    const segment = pending[0];
    if (!segment) return;
    const pulse = Math.floor(segment.beat + Math.max(0,now-segment.start)*segment.bps + 1e-8);
    if (pulse === previousPulse) return;
    previousPulse = pulse;
    showPulse(pulse);
  }
  tick();
  const timer = setInterval(tick, 30);
  return {setRoom, setMix, stop() {
    clearInterval(timer); silencePad(Math.max(head,audio.currentTime));
    output.gain.setTargetAtTime(.00001,audio.currentTime,.018);
    setTimeout(() => {output.disconnect(); music.disconnect(); padBus.disconnect(); arpBus.disconnect(); wet.disconnect(); reverb.disconnect(); pans.forEach(p=>p.disconnect());},130);
  }};
}
