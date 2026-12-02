// Edinburgh speaker p281, CSTR VCTK Corpus 0.92 (CC BY 4.0), via Piper.
export const scottyLines = {
  "hello": "Scotty here. Where to, Captain?",
  "menu": "Aye, Captain! First Orbit, Scripture Nexus, Emerald Wisdom, Toon Planet, Rainbow Promise, Father's House, Faith Stories, or Wild Encounters. Which world?",
  "greet": "Scotty here. How's it going, Captain?",
  "help": "Aye, Captain! Step onto the pad and name your planet. Feeling adventurous? Ask for a random world. Or ask me for a joke.",
  "first": "Aye, Captain! First Orbit. Mind the view on the way up.",
  "scripture": "Scripture Nexus. Coordinates set, Captain.",
  "emerald": "Emerald Wisdom. A fine place to think while I mind the engines.",
  "toon": "Toon Planet! If gravity takes the afternoon off, give me a call.",
  "rainbow": "Rainbow Promise. I've counted the colors twice, Captain.",
  "fathers": "Father's House. A peaceful landing for you, Captain.",
  "faith": "Faith Stories. The archive is waiting for you.",
  "wild": "Wild Encounters. If anything rattles, Captain, let it have the right of way.",
  "dock": "Aye, Captain! Back to the ship. I'll keep the deck under your boots.",
  "dream": "The dream board, Captain? I've got room for big ideas, but I haven't got transport coordinates for that one.",
  "j1": "I asked the computer for more power. It dimmed the lights so the engines would look brighter.",
  "j2": "The transporter passed every test. Now if I could just remember where I sent the toolbox.",
  "j3": "The captain wanted a quiet engine. Took me an hour to find the spanner rattling in my pocket.",
  "j4": "I've put the repair manual on the pad. For once, the instructions can go first."
};
export const scottyClips = new Map(Object.entries(scottyLines).map(([key, line]) => [line, "/audio/scotty/" + key + "-p281.wav"]));
