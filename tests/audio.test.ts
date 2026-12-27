import { afterEach, expect, it, vi } from "vitest";
import { ProceduralAudio } from "../src/presentation/audio";
import { chooseLocalVoice, StoryVoice } from "../src/presentation/storyVoice";
import { createDefaultSettings } from "../src/app/gameApp";

afterEach(() => vi.unstubAllGlobals());

it("reuses the audio graph on interruption and applies mute across pause and resume", () => {
  const gain = () => ({ value: 1, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
  const node = () => ({ connect: vi.fn().mockReturnThis(), start: vi.fn(), gain: gain(), frequency: gain(), Q: gain() });
  const ctx = {
    state: "suspended", currentTime: 1, sampleRate: 10,
    createGain: vi.fn(node), createOscillator: vi.fn(node), createBufferSource: node,
    createDynamicsCompressor: () => ({ ...node(), threshold: gain(), knee: gain(), ratio: gain() }),
    createBiquadFilter: node, createBuffer: () => ({ getChannelData: () => [] }),
    resume: vi.fn(async () => { ctx.state = "running"; }),
    suspend: vi.fn(async () => { ctx.state = "suspended"; })
  };
  vi.stubGlobal("window", { AudioContext: function () { return ctx; } });
  const audio = new ProceduralAudio();
  audio.unlock();
  const oscillators = ctx.createOscillator.mock.calls.length;
  expect(audio.running).toBe(true);
  ctx.state = "interrupted";
  audio.unlock();
  expect(ctx.resume).toHaveBeenCalledTimes(2);
  expect(ctx.createOscillator).toHaveBeenCalledTimes(oscillators);
  audio.setPaused(true);
  audio.unlock();
  expect(audio.running).toBe(false);
  audio.setLevels({ volumeMaster: 0, volumeAmbience: 0.3 });
  audio.setPaused(false);
  const master = ctx.createGain.mock.results[0].value.gain;
  expect(master.setValueAtTime).toHaveBeenLastCalledWith(0, 1);
});

it("prefers local Hindi for bilingual stories and never reads private lines", () => {
  const voices = [
    { lang: "hi-IN", localService: false },
    { lang: "en-IN", localService: true },
    { lang: "hi-IN", localService: true }
  ] as SpeechSynthesisVoice[];
  expect(chooseLocalVoice(voices, "both")).toBe(voices[2]);
  expect(chooseLocalVoice(voices.slice(0, 2), "both")).toBe(voices[1]);
  expect(chooseLocalVoice(voices.slice(0, 2), "hi")).toBeUndefined();
  const synth = { getVoices: () => voices, speak: vi.fn(), cancel: vi.fn() };
  vi.stubGlobal("window", { speechSynthesis: synth });
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
  const story = new StoryVoice();
  const settings = createDefaultSettings();
  const line = { id: "line", speaker: "Meera", speakerHi: "मीरा", hi: "हैलो", en: "Hello", startSec: 0, durationSec: 1 };
  story.update(line, settings);
  story.update(line, settings);
  story.update({ ...line, privateAudio: true }, settings);
  expect(synth.speak).toHaveBeenCalledTimes(1);
  expect(synth.speak.mock.calls[0][0].text).toBe(line.hi);
  expect(synth.cancel).toHaveBeenCalledOnce();
});
