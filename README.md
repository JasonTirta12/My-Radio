# Radio Kita

Next.js app that streams Indonesian radio stations and shows the song playing.

## Run
```bash
npm install
cp .env.example .env.local   # optional: add AUDD_API_TOKEN
npm run dev                  # http://localhost:3000
```

## Add stream URLs (required)
Open `src/lib/stations.ts` and paste a direct stream URL (mp3/aac) into `streamUrl` for each station.
Find it: open the station website, DevTools > Network, press play, look for the audio request
(`.mp3`, `.aac`, `/stream`, or a SHOUTcast/Icecast host). `.m3u8` (HLS) streams are not supported by the proxy yet.

## How song detection works
1. `/api/nowplaying/[id]` requests the stream with `Icy-MetaData: 1` and reads `StreamTitle`.
2. If there is no usable title and `fingerprintFallback` is true, it samples ~12 s of audio and
   asks AudD (needs `AUDD_API_TOKEN`). Results are cached (8 s for stream titles, 45 s for fingerprints).
3. The player polls every 10 s and keeps a short play history.

## Structure
- `src/app/api/stream/[id]` stream proxy (fixes CORS and http/https mixed content)
- `src/app/api/nowplaying/[id]` metadata + fingerprint fallback
- `src/lib/{stations,icy,fingerprint}.ts`
- `src/components/Player.tsx` UI

## Notes
- The proxy runs on the Node runtime; host it somewhere that allows long-lived streaming responses
  (a VPS or container). Serverless hosts with short timeouts will cut the audio.
- Frequencies in `stations.ts` should be double-checked.
