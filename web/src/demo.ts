// Demo playlist with public test streams (no TV channels) so the UI can be
// tried without an own playlist. Many entries reuse the same test streams.
const STREAMS = [
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8',
  'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
  'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
];

const GROUPS: [string, string[]][] = [
  ['Demo · Nachrichten', ['News Eins', 'News Zwei', 'Welt Aktuell', 'Info Kanal', 'Wirtschaft 24']],
  ['Demo · Sport', ['Sport Eins', 'Sport Zwei', 'Motorsport', 'Fußball Live', 'Tennis HD', 'Wintersport']],
  ['Demo · Film', ['Kino Eins', 'Kino Zwei', 'Klassiker', 'Action HD', 'Komödie', 'Drama']],
  ['Demo · Doku', ['Natur', 'Geschichte', 'Wissen', 'Reisen']],
  ['Demo · Kinder', ['Kinder Eins', 'Cartoon', 'Junior']],
  ['Demo · Musik', ['Musik Hits', 'Rock', 'Klassik Radio']],
];

export function buildDemoPlaylist(): string {
  let n = 0;
  const lines = ['#EXTM3U'];
  for (const [group, names] of GROUPS) {
    for (const name of names) {
      const url = STREAMS[n % STREAMS.length];
      n++;
      lines.push(
        '#EXTINF:-1 tvg-id="demo' + n + '" tvg-chno="' + n + '" group-title="' + group + '",' + name,
      );
      lines.push(url);
    }
  }
  return lines.join('\n');
}
