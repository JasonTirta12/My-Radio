export type Station = {
  id: string;
  name: string;
  frequency: string;
  genre: string;
  /** Sidebar categories this station appears under. */
  tags: string[];
  /** Optional station logo (put the file in /public). */
  logo?: string;
  website: string;
  /**
   * Direct stream URL (mp3/aac). Find it in the browser network tab on the
   * station's website, then paste it here. Left empty on purpose: URLs must be
   * verified before use.
   */
  streamUrl: string;
  /** Try audio fingerprinting when the stream has no ICY title. */
  fingerprintFallback: boolean;
};

export const STATIONS: Station[] = [
  { id: "prambors", name: "Prambors", frequency: "102.2 FM", genre: "Top 40 / Pop", tags: ["Pop","Top 40"], website: "https://pramborsfm.com", streamUrl: "https://stream.rcs.revma.com/q6nx17h26mpwv", fingerprintFallback: true, logo: "/prambors.png" },
  { id: "hardrock", name: "The Rockin Life", frequency: "87.6 FM", genre: "Rock / Pop", tags: ["Rock","Pop"], website: "https://hardrockfm.com", streamUrl: "https://n02.radiojar.com/7csmg90fuqruv?1796409576=&rj-tok=AAABokJkCtUAaGVN72q4q8fYWA&rj-ttl=5", fingerprintFallback: true, logo:"/TRL.jpeg" },
  { id: "genfm", name: "Gen FM", frequency: "98.7 FM", genre: "Hits / Top 40", tags: ["Top 40","Hits"], website: "https://genfm.id", streamUrl: "https://wz.mari.co.id:1936/noice_genfm/genfm/playlist.m3u8", fingerprintFallback: true, logo:"/gen.jpg" },
  { id: "oz", name: "OZ Radio", frequency: "103.1 FM", genre: "Pop / Top 40", tags: ["Pop","Top 40"], website: "https://ozmedianet.com/oz-bandung", streamUrl: "https://streaming.ozradio.id:8443/ozbandung", fingerprintFallback: true, logo: "/oz-logo.png" },
  { id: "ardan", name: "Ardan FM", frequency: "105.9 FM", genre: "Pop / Top 40", tags: ["Pop","Top 40"], website: "https://ardanradio.com", streamUrl: "https://stream.rcs.revma.com/ugpyzu9n5k3vv", fingerprintFallback: true, logo:"/Logo Ardan.png" },
  { id: "delta", name: "Delta FM", frequency: "99.1 FM", genre: "Hot AC", tags: ["Hot AC","Pop"], website: "https://deltafm.com", streamUrl: "", fingerprintFallback: true },
  { id: "trax", name: "Trax FM", frequency: "101.8 FM", genre: "Pop / Top 40", tags: ["Pop","Top 40"], website: "https://traxfm.com", streamUrl: "", fingerprintFallback: true },
  { id: "jak", name: "Jak FM", frequency: "101.0 FM", genre: "Pop / Dance", tags: ["Pop","Dance"], website: "https://jakfm.com", streamUrl: "https://ic2.mari.co.id:8443/jakfm", fingerprintFallback: true, logo: "/jak.png"  },
];

export const getStation = (id: string) => STATIONS.find((s) => s.id === id);

export const CATEGORIES = Array.from(new Set(STATIONS.flatMap((s) => s.tags))).sort();
