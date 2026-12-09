/**
 * Central Configuration for EUPHORIA: WAY TO LATVERIA
 * Edit text sequences, timing, colors, and asset paths here without touching engine code.
 */

export const EXPERIENCE_CONFIG = {
  title: "EUPHORIA",
  tagline: "WAY TO LATVERIA",
  institution: "Computer Science Department • Rajagiri College of Social Sciences",
  totalDuration: 68.0, // seconds (60-75s cinematic experience)

  assets: {
    platformModel: "./assets/models/ancient-platform-mechanism.glb",
    pillarsModel: "./assets/models/four-monumental-pillars.glb",
    royalCoreModel: "./assets/models/royal-monument-core.glb",
    usdzFallback: "./assets/models/way-to-latveria-ar.usdz",
    serifGlyphs: "./assets/fonts/latveria_serif.json",
    displayGlyphs: "./assets/fonts/latveria_display.json",
  },

  palette: {
    emerald: 0x16f588,
    cyanEmerald: 0x36ffd2,
    gold: 0xe6b84c,
    obsidian: 0x0b0e12,
    stone: 0x454844,
    fog: 0x040907,
  },

  scenes: [
    { id: 1, name: "SCENE 01 – THE SIGNAL", start: 0.0, end: 6.0 },
    { id: 2, name: "SCENE 02 – EARTH DESTRUCTION", start: 6.0, end: 14.0 },
    { id: 3, name: "SCENE 03 – THE ANCIENT MECHANISM", start: 14.0, end: 23.0 },
    { id: 4, name: "SCENE 04 – THE FOUR PILLARS", start: 23.0, end: 32.0 },
    { id: 5, name: "SCENE 05 – THE ENERGY EXPLOSION", start: 32.0, end: 40.0 },
    { id: 6, name: "SCENE 06 – THE TITLE EMERGENCE", start: 40.0, end: 49.0 },
    { id: 7, name: "SCENE 07 – FIREWORKS SHOW", start: 49.0, end: 59.0 },
    { id: 8, name: "SCENE 08 – FINAL BRAND REVEAL", start: 59.0, end: 68.0 },
  ],

  /**
   * Editable Dynamic Text Animation Sequence (all 7 stages).
   * Supported transitions:
   *  - 'erupt_underground'
   *  - 'particle_assemble'
   *  - 'metallic_rotate'
   *  - 'emerald_reveal_shatter'
   *  - 'golden_coalesce'
   *  - 'latveria_monolith_eruption'
   *  - 'explode_reform_finale'
   */
  textSequence: [
    {
      id: "seq-1",
      text: "THE LEGEND BEGINS",
      subtext: "",
      transition: "erupt_underground",
      font: "serif",
      startTime: 1.4,
      endTime: 7.4,
      y: 1.55,
      scale: 0.24,
    },
    {
      id: "seq-2",
      text: "BEYOND THE ORDINARY",
      subtext: "",
      transition: "particle_assemble",
      font: "serif",
      startTime: 8.2,
      endTime: 14.5,
      y: 1.65,
      scale: 0.22,
    },
    {
      id: "seq-3",
      text: "A KINGDOM AWAKENS",
      subtext: "",
      transition: "metallic_rotate",
      font: "serif",
      startTime: 15.2,
      endTime: 22.5,
      y: 1.72,
      scale: 0.24,
    },
    {
      id: "seq-4",
      text: "ENTER THE UNKNOWN",
      subtext: "",
      transition: "emerald_reveal_shatter",
      font: "serif",
      startTime: 23.6,
      endTime: 31.4,
      y: 1.82,
      scale: 0.23,
    },
    {
      id: "seq-5",
      text: "THE WAY TO",
      subtext: "",
      transition: "golden_coalesce",
      font: "serif",
      startTime: 33.4,
      endTime: 39.8,
      y: 1.92,
      scale: 0.29,
    },
    {
      id: "seq-6",
      text: "LATVERIA",
      subtext: "",
      transition: "latveria_monolith_eruption",
      font: "display",
      startTime: 40.3,
      endTime: 50.5,
      y: 1.88,
      scale: 0.44,
    },
    {
      id: "seq-7",
      text: "EUPHORIA",
      subtext: "WAY TO LATVERIA",
      transition: "explode_reform_finale",
      font: "display",
      startTime: 58.6,
      endTime: 68.0,
      y: 2.02,
      scale: 0.46,
    },
  ],

  fireworkSchedule: [
    { time: 49.3, origin: [1.3, 0.25, 1.1], target: [1.1, 3.3, 0.8], type: "golden" },
    { time: 50.2, origin: [-1.3, 0.25, 1.1], target: [-1.0, 3.6, 0.6], type: "emerald" },
    { time: 51.3, origin: [0.0, 0.25, -1.4], target: [0.1, 3.9, -0.9], type: "multistage" },
    { time: 52.6, origin: [1.2, 0.25, -1.2], target: [1.3, 3.4, -0.7], type: "emerald" },
    { time: 53.8, origin: [-1.2, 0.25, -1.2], target: [-1.2, 3.7, -0.8], type: "golden" },
    { time: 55.0, origin: [0.6, 0.25, 1.3], target: [0.4, 4.1, 0.4], type: "multistage" },
    { time: 56.4, origin: [-0.8, 0.25, 1.3], target: [-0.7, 3.6, 0.5], type: "golden" },
    { time: 57.6, origin: [0.0, 0.25, 0.0], target: [0.0, 4.2, -0.4], type: "emerald" },
    // Finale climax bursts in Scene 08
    { time: 62.1, origin: [1.3, 0.3, 1.2], target: [1.2, 3.8, 0.4], type: "golden" },
    { time: 62.3, origin: [-1.3, 0.3, 1.2], target: [-1.2, 3.8, 0.4], type: "emerald" },
    { time: 63.0, origin: [0.0, 0.3, -1.3], target: [0.0, 4.3, -0.5], type: "multistage" },
    { time: 64.2, origin: [1.2, 0.3, -1.2], target: [1.0, 3.9, -0.6], type: "golden" },
    { time: 64.5, origin: [-1.2, 0.3, -1.2], target: [-1.0, 3.9, -0.6], type: "emerald" },
    { time: 65.5, origin: [0.0, 0.3, 0.0], target: [0.0, 4.5, 0.0], type: "multistage" },
  ],
};
