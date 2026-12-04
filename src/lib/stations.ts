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
  { id: "hardrock", name: "Hard Rock FM", frequency: "87.6 FM", genre: "Rock / Pop", tags: ["Rock","Pop"], website: "https://hardrockfm.com", streamUrl: "", fingerprintFallback: true },
  { id: "genfm", name: "Gen FM", frequency: "98.7 FM", genre: "Hits / Top 40", tags: ["Top 40","Hits"], website: "https://genfm.id", streamUrl: "", fingerprintFallback: true },
  { id: "delta", name: "Delta FM", frequency: "99.1 FM", genre: "Hot AC", tags: ["Hot AC","Pop"], website: "https://deltafm.com", streamUrl: "", fingerprintFallback: true },
  { id: "trax", name: "Trax FM", frequency: "101.8 FM", genre: "Pop / Top 40", tags: ["Pop","Top 40"], website: "https://traxfm.com", streamUrl: "", fingerprintFallback: true },
  { id: "jak", name: "Jak FM", frequency: "101.0 FM", genre: "Pop / Dance", tags: ["Pop","Dance"], website: "https://jakfm.com", streamUrl: "https://ic2.mari.co.id:8443/jakfm", fingerprintFallback: true, logo: "/jak.png"  },
];

export const getStation = (id: string) => STATIONS.find((s) => s.id === id);

export const CATEGORIES = Array.from(new Set(STATIONS.flatMap((s) => s.tags))).sort();
