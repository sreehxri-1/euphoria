/**
 * Central Configuration for EUPHORIA: WAY TO LATVERIA (40-Second Cinematic Experience)
 */

export const EXPERIENCE_CONFIG = {
  title: "EUPHORIA",
  tagline: "WAY TO LATVERIA",
  institution: "Computer Science Department • Rajagiri College of Social Sciences",
  totalDuration: 40.0, // Exact 40-second cinematic reveal!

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
    { id: 1, name: "SCENE 01 – THE SIGNAL", start: 0.0, end: 3.5 },
    { id: 2, name: "SCENE 02 – EARTH DESTRUCTION", start: 3.5, end: 8.5 },
    { id: 3, name: "SCENE 03 – THE ANCIENT MECHANISM", start: 8.5, end: 14.0 },
    { id: 4, name: "SCENE 04 – THE FOUR PILLARS", start: 14.0, end: 19.5 },
    { id: 5, name: "SCENE 05 – THE ENERGY EXPLOSION", start: 19.5, end: 24.5 },
    { id: 6, name: "SCENE 06 – THE TITLE EMERGENCE", start: 24.5, end: 30.5 },
    { id: 7, name: "SCENE 07 – FIREWORKS SHOW", start: 30.5, end: 35.5 },
    { id: 8, name: "SCENE 08 – FINAL BRAND REVEAL", start: 35.5, end: 40.0 },
  ],

  textSequence: [
    {
      id: "seq-1",
      text: "THE LEGEND BEGINS",
      subtext: "",
      transition: "erupt_underground",
      font: "serif",
      startTime: 0.8,
      endTime: 4.3,
      y: 1.55,
      scale: 0.24,
    },
    {
      id: "seq-2",
      text: "BEYOND THE ORDINARY",
      subtext: "",
      transition: "particle_assemble",
      font: "serif",
      startTime: 4.6,
      endTime: 8.6,
      y: 1.65,
      scale: 0.22,
    },
    {
      id: "seq-3",
      text: "A KINGDOM AWAKENS",
      subtext: "",
      transition: "metallic_rotate",
      font: "serif",
      startTime: 9.0,
      endTime: 13.8,
      y: 1.72,
      scale: 0.24,
    },
    {
      id: "seq-4",
      text: "ENTER THE UNKNOWN",
      subtext: "",
      transition: "emerald_reveal_shatter",
      font: "serif",
      startTime: 14.3,
      endTime: 19.3,
      y: 1.82,
      scale: 0.23,
    },
    {
      id: "seq-5",
      text: "THE WAY TO",
      subtext: "",
      transition: "golden_coalesce",
      font: "serif",
      startTime: 19.8,
      endTime: 24.2,
      y: 1.92,
      scale: 0.29,
    },
    {
      id: "seq-6",
      text: "LATVERIA",
      subtext: "",
      transition: "latveria_monolith_eruption",
      font: "display",
      startTime: 24.5,
      endTime: 30.8,
      y: 1.88,
      scale: 0.44,
    },
    {
      id: "seq-7",
      text: "EUPHORIA",
      subtext: "WAY TO LATVERIA",
      transition: "explode_reform_finale",
      font: "display",
      startTime: 34.8,
      endTime: 999.0, // Remains displayed heroically after the 40s reveal!
      y: 2.02,
      scale: 0.46,
    },
  ],

  fireworkSchedule: [
    { time: 30.6, origin: [1.3, 0.25, 1.1], target: [1.1, 3.3, 0.8], type: "golden" },
    { time: 31.3, origin: [-1.3, 0.25, 1.1], target: [-1.0, 3.6, 0.6], type: "emerald" },
    { time: 32.1, origin: [0.0, 0.25, -1.4], target: [0.1, 3.9, -0.9], type: "multistage" },
    { time: 33.0, origin: [1.2, 0.25, -1.2], target: [1.3, 3.4, -0.7], type: "emerald" },
    { time: 33.9, origin: [-1.2, 0.25, -1.2], target: [-1.2, 3.7, -0.8], type: "golden" },
    { time: 34.7, origin: [0.5, 0.25, 1.3], target: [0.3, 4.1, 0.4], type: "multistage" },
    // Finale bursts in Scene 08
    { time: 36.8, origin: [1.3, 0.3, 1.2], target: [1.2, 3.8, 0.4], type: "golden" },
    { time: 37.0, origin: [-1.3, 0.3, 1.2], target: [-1.2, 3.8, 0.4], type: "emerald" },
    { time: 37.8, origin: [0.0, 0.3, -1.3], target: [0.0, 4.3, -0.5], type: "multistage" },
    { time: 38.6, origin: [0.0, 0.3, 0.0], target: [0.0, 4.5, 0.0], type: "multistage" },
  ],
};
