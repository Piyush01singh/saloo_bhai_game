import type { SceneDef } from "../../src/contracts";

export const SCENES: readonly SceneDef[] = [
  {
    id: "scene.blank_at_bridge",
    title: "The House Goes Quiet",
    titleHi: "हॉल में सन्नाटा",
    cameraPreset: "cinema_screen_blank",
    durationSec: 12,
    lines: [
      {
        id: "b1",
        speaker: "Meera",
        speakerHi: "मीरा",
        hi: "NB 04 2711. कबीर, बाहर जाकर अपनी प्लेट पढ़कर बताओ।",
        en: "NB 04 2711. Kabir, go outside and read me yours.",
        startSec: 0,
        durationSec: 4
      },
      {
        id: "b2",
        speaker: "Raghu",
        speakerHi: "रघु",
        hi: "मैंने छठी रील रिवाइंड बेंच पर छोड़ दी।",
        en: "I left Six on the rewind bench.",
        startSec: 4.2,
        durationSec: 3.6
      },
      {
        id: "b3",
        speaker: "Kabir",
        speakerHi: "कबीर",
        hi: "तो तुम मेरे साथ चल रहे हो।",
        en: "Then you're coming with me.",
        startSec: 8,
        durationSec: 3.2
      }
    ]
  },
  {
    id: "scene.match_cut",
    title: "The Cut · Two Fingers, Wink, Two Taps",
    titleHi: "मैच कट · दो उँगलियाँ, इशारा, दो थपकी",
    cameraPreset: "film_match_cut",
    durationSec: 10,
    lines: [
      {
        id: "m1",
        speaker: "Raghu",
        speakerHi: "रघु",
        hi: "मैं पूरे रास्ते वही याद करता आया।",
        en: "I remembered it all the way here.",
        startSec: 0,
        durationSec: 3
      },
      {
        id: "m2",
        speaker: "Film Cut",
        speakerHi: "फ़िल्म कट",
        hi: "दो उँगलियाँ। आँख का इशारा। स्टीयरिंग पर दो थपकी — और डैशबोर्ड का गुप्त पल्ला खुल गया।",
        en: "Two fingers. A wink. Two taps — and a narrow panel above the glovebox drops open.",
        startSec: 3.2,
        durationSec: 3.8
      },
      {
        id: "m3",
        speaker: "Meera",
        speakerHi: "मीरा",
        hi: "कबीर। वह दोबारा करना।",
        en: "Kabir. Do that again.",
        startSec: 7.2,
        durationSec: 2.5
      }
    ]
  },
  {
    id: "scene.balcony_arrival",
    title: "The Other Bank",
    titleHi: "दूसरा किनारा",
    cameraPreset: "balcony_reveal",
    durationSec: 6,
    lines: [
      {
        id: "ba1",
        speaker: "Meera",
        speakerHi: "मीरा",
        hi: "शहर की बसों का शोर पीछे छूट गया। ऊपर सर्वे बालकनी से पूरा पुल दिखता है।",
        en: "The city bus horns fade behind us. From the survey balcony above, the whole bridge fits.",
        startSec: 0,
        durationSec: 5.9
      }
    ]
  },
  {
    id: "scene.river_confession",
    title: "A Voice Without a Face (Private)",
    titleHi: "बिना चेहरे की आवाज़ (निजी)",
    cameraPreset: "river_confession",
    privateAudioOnly: true,
    durationSec: 14,
    lines: [
      {
        id: "rc1",
        speaker: "Meera",
        speakerHi: "मीरा",
        hi: "क्या मैं यह रिकॉर्ड कर सकती हूँ?",
        en: "May I record this?",
        startSec: 0,
        durationSec: 2.6,
        privateAudio: true
      },
      {
        id: "rc2",
        speaker: "Raghu",
        speakerHi: "रघु",
        hi: "सिर्फ़ आवाज़। अभी के लिए।",
        en: "Just the sound. For now.",
        startSec: 2.8,
        durationSec: 2.6,
        privateAudio: true
      },
      {
        id: "rc3",
        speaker: "Raghu",
        speakerHi: "रघु",
        hi: "देव ने उनसे कहा था कि उन्होंने स्टीयरिंग मोड़ दिया था। बाक़ी सब मैंने उन्हें खुद भरने दिया।",
        en: "Dev told them he'd turned the wheel. That much was true. I let them fill in the rest.",
        startSec: 5.6,
        durationSec: 4.5,
        privateAudio: true
      },
      {
        id: "rc4",
        speaker: "Raghu",
        speakerHi: "रघु",
        hi: "यह रिकॉर्डिंग हम दोनों के बीच रहने देना। मैं वहाँ जाकर कहूँगा।",
        en: "Keep the recording between us. I'll say it there.",
        startSec: 10.2,
        durationSec: 3.4,
        privateAudio: true
      }
    ]
  },
  {
    id: "scene.b2_reveal",
    title: "After the Oranges",
    titleHi: "संतरों के बाद",
    cameraPreset: "b2_screening_full",
    durationSec: 18,
    lines: [
      {
        id: "o1",
        speaker: "Raghu",
        speakerHi: "रघु",
        hi: "आज दोपहर मैंने ही आख़िरी रील केस से निकाली थी। सोचा था एक और रात चुप रह लूँगा।",
        en: "I took the last reel out of its case this afternoon. I thought I could get through one more night without telling you this.",
        startSec: 0,
        durationSec: 4.7
      },
      {
        id: "o2",
        speaker: "B2 Print",
        speakerHi: "B2 प्रिंट",
        hi: "फ़्रेम के दाईं तरफ़ सफ़ेद आस्तीन खिंचती है। जीप लड़के से हटकर फल के ठेले में जाती है।",
        en: "At the right of the frame a white sleeve jerks tight. The jeep turns away from the boy and hits the stall.",
        startSec: 4.7,
        durationSec: 4.8
      },
      {
        id: "o3",
        speaker: "B2 Print",
        speakerHi: "B2 प्रिंट",
        hi: "देव बाहर निकलकर केबल छुड़ाता है। रघु का हाथ बोनट पर रखकर दो बार थपकी देता है। लड़का जवाब में दो बार थपकी देता है।",
        en: "Dev climbs out, frees the cable, puts Raghu's hand on the bonnet and taps twice. The boy taps twice in reply.",
        startSec: 9.7,
        durationSec: 4.6
      },
      {
        id: "o4",
        speaker: "Kabir",
        speakerHi: "कबीर",
        hi: "तुम चलाओ। मैं खिड़की से बाहर देखना चाहता हूँ।",
        en: "You drive. I want to look out of the window.",
        startSec: 14.5,
        durationSec: 3.2
      }
    ]
  },
  {
    id: "scene.postcard_share",
    title: "The Monsoon Postcard",
    titleHi: "मानसून पोस्टकार्ड",
    cameraPreset: "postcard_share",
    durationSec: 5,
    lines: [
      {
        id: "p1",
        speaker: "Meera",
        speakerHi: "मीरा",
        hi: "मोहल्ला प्रदर्शनी के लिए घड़ी मेहराब की यह तस्वीर तैयार है।",
        en: "The matched clock arch photograph is ready for the neighbourhood exhibition.",
        startSec: 0,
        durationSec: 4.5
      }
    ]
  }
];
