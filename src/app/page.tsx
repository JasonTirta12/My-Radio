import Player from "@/components/Player";
import { STATIONS } from "@/lib/stations";

export default function Home() {
  return <Player stations={STATIONS} />;
}
