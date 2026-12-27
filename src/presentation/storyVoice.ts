import type { SettingsDTO, SubtitleLine } from "../contracts";
import { hasVoiceClip, VoicePlayer } from "./voicePlayer";

// Use only installed voices. Never send dialogue to a remote speech service.
export function chooseLocalVoice(voices: readonly SpeechSynthesisVoice[], language: SettingsDTO["subtitleLanguage"]) {
  const local = voices.filter(v => v.localService);
  const hindi = local.find(v => /^hi([-_]|$)/i.test(v.lang));
  const english = local.find(v => /^en[-_]IN$/i.test(v.lang)) ?? local.find(v => /^en([-_]|$)/i.test(v.lang));
  return language === "en" ? english : language === "hi" ? hindi : hindi ?? english;
}

export class StoryVoice {
  private active?: SubtitleLine;
  private player = new VoicePlayer();
  private synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;

  constructor() {
    this.synth?.getVoices(); // Some browsers populate the list asynchronously.
  }

  stop(): void {
    if (this.active) this.synth?.cancel();
    this.player.stop();
    this.active = undefined;
  }

  update(line: SubtitleLine | undefined, settings: SettingsDTO): boolean {
    if (line === this.active) return false;
    // A voice may run on over the silent film captions that follow it.
    if (line && this.player.playing && line.speaker === "B2 Print") return false;
    this.stop();
    if (!line || line.privateAudio || settings.storyVoice === false ||
        !["Meera", "Raghu", "Kabir", "Studio Radio"].includes(line.speaker)) return false;
    const volume = settings.volumeVoice * settings.volumeMaster;
    if (volume <= 0) return false;
    // Bundled Hindi clips sound the same on every device; installed voices are only a fallback.
    if (settings.subtitleLanguage !== "en" && hasVoiceClip(`scene_${line.id}`)) {
      this.active = line;
      void this.player.play(`scene_${line.id}`, Math.min(1, volume), 1500);
      return true;
    }
    if (!this.synth) return false;
    const voice = chooseLocalVoice(this.synth.getVoices(), settings.subtitleLanguage);
    if (!voice) return false;
    const utterance = new SpeechSynthesisUtterance(/^hi/i.test(voice.lang) ? line.hi : line.en);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.volume = Math.min(1, volume);
    utterance.rate = line.speaker === "Studio Radio" ? 0.98 : 1.06;
    utterance.pitch = line.speaker === "Studio Radio" ? 0.84 : 1.0;
    this.active = line;
    this.synth.speak(utterance);
    return true;
  }
}
