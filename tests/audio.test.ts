import { afterEach, expect, it, vi } from "vitest";
import { ProceduralAudio } from "../src/presentation/audio";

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
  audio.setLevels({ volume: 0 });
  audio.setPaused(false);
  const master = ctx.createGain.mock.results[0].value.gain;
  expect(master.setValueAtTime).toHaveBeenLastCalledWith(0, 1);
});
