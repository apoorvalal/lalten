"use strict";

const screenButton = document.querySelector("#screen-play");
const screenPanel = document.querySelector("#screen-panel");
const screenStatus = document.querySelector("#screen-status");
const screenAudio = document.querySelector("#screen-audio");
const screenRate = 22050;
let screenLoop;

// Give the native media player a complete local file. It can loop the music
// while the OS suspends the page, including the scheduler and UI timers.
function waveHeader(frames, rate) {
  const bytes = new ArrayBuffer(44), view = new DataView(bytes);
  function tag(offset, name) {
    for (let i = 0; i < name.length; i++) view.setUint8(offset + i, name.charCodeAt(i));
  }
  tag(0, "RIFF"); view.setUint32(4, 36 + frames * 4, true); tag(8, "WAVE");
  tag(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 2, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, frames * 4, true);
  return bytes;
}

async function renderScreenAudio(mix, current) {
  const rate = screenRate, bps = mix.bpm / 60, barTime = 4 / bps;
  const chartBars = mix.notes.length;
  const moving = mix.levels.arps > 0 && mix.ratio > 1;
  const passes = moving ? Math.max(1, Math.ceil(60 / (chartBars * barTime))) : 1;
  const totalBars = passes * chartBars;
  const frameAt = bar => Math.round(bar * barTime * rate);
  const parts = [waveHeader(frameAt(totalBars), rate)];
  const chunkBars = Math.max(1, Math.floor(16 / barTime));
  // Render preceding bars too, so oscillator releases and convolution tails
  // survive chunk boundaries. Only the requested frames enter the file.
  const preBars = Math.ceil(4.1 / barTime);
  for (let bar = 0; bar < totalBars; bar += chunkBars) {
    if (!current()) return;
    const end = Math.min(bar + chunkBars, totalBars), first = bar - preBars;
    const frames = frameAt(end) - frameAt(first);
    const ctx = new OfflineAudioContext(2, frames, rate);
    const {padBus, pans} = createMix(ctx.destination, mix.levels, mix.room);
    for (let i = first; i < end; i++) {
      const time = (i - first) * barTime;
      if (mix.levels.pad) {
        const notes = mix.notes.at(i % chartBars);
        heldChord(notes, time, padBus)(time + barTime);
      }
      if (mix.click) {
        for (let beat = 0; beat < 4; beat++) soundClick(time + beat / bps, beat === 0, ctx.destination);
      }
    }
    if (mix.levels.arps) {
      for (const [i, ratio] of [1, mix.ratio].entries()) {
        scheduleArp(first * 4 * ratio, (end - first) * 4 * ratio, 0, bps * ratio, pans[i], mix.arps);
      }
    }
    const rendered = await ctx.startRendering();
    if (!current()) return;
    const left = rendered.getChannelData(0), right = rendered.getChannelData(1);
    const skip = frameAt(bar) - frameAt(first);
    const pcm = new Int16Array((frames - skip) * 2);
    for (let i = skip, out = 0; i < frames; i++) {
      pcm[out++] = Math.max(-1, Math.min(1, left[i])) * 32767;
      pcm[out++] = Math.max(-1, Math.min(1, right[i])) * 32767;
    }
    parts.push(new Blob([pcm]));
    if (end < totalBars) screenStatus.textContent = `Preparing the screen-off loop… ${Math.floor(end * 100 / totalBars)}%`;
  }
  return new Blob(parts, {type:"audio/wav"});
}

function setScreenSession(enabled) {
  const session = navigator.mediaSession;
  if (!session) return;
  if (enabled && window.MediaMetadata) {
    const label = document.querySelector("#score-title").textContent;
    session.metadata = new MediaMetadata({title:label, artist:"RoboEno", album:"Lalten",
      artwork:[{src:new URL("./ui/roboeno.webp", location.href).href, type:"image/webp"}]});
  } else {
    session.metadata = null;
  }
  const actions = {play:playScreenAudio, pause:() => screenAudio.pause(), stop:closeScreenLoop};
  for (const [name, handler] of Object.entries(actions)) {
    try { session.setActionHandler(name, enabled ? handler : null); } catch { /* Optional OS control. */ }
  }
  session.playbackState = enabled ? (screenAudio.paused ? "paused" : "playing") : "none";
}

async function playScreenAudio() {
  const source = screenAudio.src;
  try {
    await screenAudio.play();
  } catch {
    if (screenLoop && screenAudio.src === source && screenAudio.paused) {
      screenStatus.textContent = "Ready. Tap Play in the audio controls, then lock your screen.";
    }
  }
}

function closeScreenLoop() {
  const state = screenLoop;
  if (!state) return;
  screenLoop = undefined;
  clearTimeout(state.timer);
  screenAudio.pause();
  screenAudio.removeAttribute("src");
  screenAudio.load();
  if (state.url) URL.revokeObjectURL(state.url);
  setScreenSession(false);
  try { if (state.previousSessionType) navigator.audioSession.type = state.previousSessionType; } catch { /* Optional. */ }
  screenPanel.hidden = screenAudio.hidden = true;
  screenButton.textContent = "Screen-off loop";
  screenButton.setAttribute("aria-expanded", "false");
  score.querySelector(".active")?.classList.remove("active");
  if (phrase.form) practiceReady();
  else position.textContent = phrase.chords.length + " chords";
}

function refreshScreenLoop() {
  const state = screenLoop;
  if (!state) return;
  const track = phrase;
  const mix = {notes:voices, arps:arpeggios, bpm:currentBpm(), room:Number(roomInput.value)/100,
    click:clickTrack.checked, ratio:1 + Number(phaseInput.value)/100, levels:layerLevels()};
  const key = [mix.bpm, mix.room, mix.click, mix.ratio, mix.levels.arps, voicingInput.value,
    bassOctave.checked, topOctave.checked].join("/");
  if (state.track === track && state.key === key) return;
  state.track = track;
  state.key = key;
  const job = ++state.job;
  const current = () => screenLoop === state && state.job === job;
  clearTimeout(state.timer);
  screenStatus.textContent = "Preparing the screen-off loop…";
  state.timer = setTimeout(async () => {
    try {
      const blob = await renderScreenAudio(mix, current);
      if (!current()) return;
      const resume = !state.url || !screenAudio.paused;
      const beat = state.recordedTrack === track ? screenAudio.currentTime * state.bpm / 60 : 0;
      const oldUrl = state.url;
      state.url = URL.createObjectURL(blob);
      state.recordedTrack = track;
      state.bpm = mix.bpm;
      screenAudio.src = state.url;
      // Before metadata is available, currentTime sets the default start position.
      screenAudio.currentTime = (beat * 60 / mix.bpm) % ((blob.size - 44) / (screenRate * 4));
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      screenAudio.hidden = false;
      screenStatus.textContent = "Ready for screen-off playback.";
      setScreenSession(true);
      if (resume) await playScreenAudio();
    } catch {
      if (current()) {
        state.key = undefined;
        screenStatus.textContent = "Couldn’t prepare this loop. Close it and try again, or use live playback.";
      }
    }
  }, state.url || job > 1 ? 200 : 0);
}

function screenCue() {
  if (screenLoop?.recordedTrack !== phrase || !screenLoop?.url) return;
  const pulse = Math.floor(screenAudio.currentTime * screenLoop.bpm / 60);
  showPulse(pulse);
}

screenButton.addEventListener("click", () => {
  if (screenLoop) return closeScreenLoop();
  audioAction++;
  stopStudy();
  stop();
  screenLoop = {job:0};
  try {
    if (navigator.audioSession) {
      screenLoop.previousSessionType = navigator.audioSession.type;
      navigator.audioSession.type = "playback";
    }
  } catch { /* Optional on mobile. */ }
  screenButton.textContent = "Close screen-off loop";
  screenButton.setAttribute("aria-expanded", "true");
  screenPanel.hidden = false;
  refreshScreenLoop();
});
clickTrack.addEventListener("change", () => refreshSound(clickTrack));
screenAudio.addEventListener("playing", () => {
  if (!screenLoop?.url) return;
  if (navigator.mediaSession) navigator.mediaSession.playbackState = "playing";
  screenStatus.textContent = "Playing. You can lock your screen.";
  screenCue();
});
screenAudio.addEventListener("pause", () => {
  if (!screenLoop?.url || !screenAudio.paused) return;
  if (navigator.mediaSession) navigator.mediaSession.playbackState = "paused";
  screenStatus.textContent = "Paused. Press Play to resume.";
});
screenAudio.addEventListener("error", () => {
  if (screenLoop?.url && screenAudio.error) screenStatus.textContent = "The audio player couldn’t open this loop. Close it and try again.";
});
screenAudio.addEventListener("timeupdate", screenCue);
document.addEventListener("visibilitychange", () => { if (!document.hidden) screenCue(); });
