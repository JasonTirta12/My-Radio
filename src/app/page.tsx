import Player from "@/components/Player";
import { STATIONS, CATEGORIES } from "@/lib/stations";

export default function Home() {
  return <Player stations={STATIONS} categories={CATEGORIES} />;
}
