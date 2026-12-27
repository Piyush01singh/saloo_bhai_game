import type { SettingsDTO, SubtitleLine } from "../contracts";

// Use only installed voices. Never send dialogue to a remote speech service.
export function chooseLocalVoice(voices: readonly SpeechSynthesisVoice[], language: SettingsDTO["subtitleLanguage"]) {
  const local = voices.filter(v => v.localService);
  const hindi = local.find(v => /^hi([-_]|$)/i.test(v.lang));
  const english = local.find(v => /^en[-_]IN$/i.test(v.lang)) ?? local.find(v => /^en([-_]|$)/i.test(v.lang));
  return language === "en" ? english : language === "hi" ? hindi : hindi ?? english;
}

export class StoryVoice {
  private active?: SubtitleLine;
  private synth = window.speechSynthesis;

  constructor() {
    this.synth?.getVoices(); // Some browsers populate the list asynchronously.
  }

  stop(): void {
    if (this.active) this.synth.cancel();
    this.active = undefined;
  }

  update(line: SubtitleLine | undefined, settings: SettingsDTO): void {
    if (!this.synth || line === this.active) return;
    this.stop();
    if (!line || line.privateAudio || settings.storyVoice === false ||
        !["Meera", "Raghu", "Kabir"].includes(line.speaker)) return;
    const volume = settings.volumeVoice * settings.volumeMaster;
    if (volume <= 0) return;
    const voice = chooseLocalVoice(this.synth.getVoices(), settings.subtitleLanguage);
    if (!voice) return;
    const utterance = new SpeechSynthesisUtterance(/^hi/i.test(voice.lang) ? line.hi : line.en);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.volume = Math.min(1, volume);
    utterance.rate = 1.06;
    this.active = line;
    this.synth.speak(utterance);
  }
}
