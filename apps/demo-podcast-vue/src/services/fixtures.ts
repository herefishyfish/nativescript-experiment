import type { Episode, PodcastCategory, PodcastShow, RadioStation } from '../models/podcast.js';

export const BROWSE_CATEGORIES: readonly PodcastCategory[] = [
  { id: 'technology', name: 'Technology', icon: 'res://ic_bolt', accentColor: '#38BDF8', showCount: 3 },
  { id: 'design', name: 'Design', icon: 'res://ic_palette', accentColor: '#A855F7', showCount: 2 },
  { id: 'science', name: 'Science', icon: 'res://ic_science', accentColor: '#10B981', showCount: 2 },
  { id: 'security', name: 'Security', icon: 'res://ic_shield', accentColor: '#F43F5E', showCount: 1 },
  { id: 'comedy', name: 'Comedy', icon: 'res://ic_mic', accentColor: '#F59E0B', showCount: 1 },
  { id: 'news', name: 'News', icon: 'res://ic_news', accentColor: '#EC4899', showCount: 1 },
];

export const FIXTURE_SHOWS: readonly PodcastShow[] = [
  {
    id: 'show-syntax',
    title: 'Syntax - Tasty Web Dev Treats',
    author: 'Wes Bos & Scott Tolinski',
    category: 'technology',
    description:
      'Full-stack JavaScript, CSS Grid, Vue 3, Rust tooling, and native mobile runtime deep dives served twice a week.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/14/0a/50/140a50d8-f974-6542-e6d5-8362701cde23/mza_16091458091864441720.jpeg/600x600bb.jpg',
    feedUrl: 'https://feeds.megaphone.fm/FSI1483080183',
    accentColor: '#F59E0B',
    episodeCount: 842,
    rating: '4.9',
  },
  {
    id: 'show-darknet',
    title: 'Darknet Diaries',
    author: 'Jack Rhysider',
    category: 'security',
    description:
      'True stories from the dark side of the Internet: red-team operations, incident response, and cryptography history.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/3a/80/a7/3a80a7db-5620-f77b-9935-016e61cc2fbc/mza_9399859904175514567.jpg/600x600bb.jpg',
    feedUrl: 'https://podcast.darknetdiaries.com',
    accentColor: '#F43F5E',
    episodeCount: 154,
    rating: '4.9',
  },
  {
    id: 'show-99pi',
    title: '99% Invisible',
    author: 'Roman Mars',
    category: 'design',
    description:
      'Exploring the unnoticed architecture, sound design, and industrial craft that silently shape everyday life.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/79/d0/35/79d035ea-9043-b43e-7380-33cd47bd968b/mza_2606971010425550919.jpg/600x600bb.jpg',
    feedUrl: 'https://feeds.simplecast.com/BqbsxVfO',
    accentColor: '#A855F7',
    episodeCount: 612,
    rating: '4.8',
  },
  {
    id: 'show-waveform',
    title: 'Waveform: The MKBHD Podcast',
    author: 'Marques Brownlee & Andrew Manganelli',
    category: 'technology',
    description:
      'Mobile hardware benchmarks, display pipelines, silicon architecture, and creator studio gear.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/41/05/7a/41057aba-90a5-679e-9750-05a9b05b0544/mza_18207446647865039831.jpg/600x600bb.jpg',
    feedUrl: 'https://feeds.megaphone.fm/STU4418364045',
    accentColor: '#38BDF8',
    episodeCount: 274,
    rating: '4.8',
  },
  {
    id: 'show-acquired',
    title: 'Acquired',
    author: 'Ben Gilbert & David Rosenthal',
    category: 'technology',
    description:
      'Every company has a story. Multi-hour deep dives into the playbooks behind the greatest technology franchises.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/a8/e1/de/a8e1deff-9f88-4e55-a541-b0dc793c0cdc/mza_11539673419613154037.jpg/600x600bb.jpg',
    feedUrl: 'https://feeds.transistor.fm/acquired',
    accentColor: '#10B981',
    episodeCount: 189,
    rating: '4.9',
  },
  {
    id: 'show-science',
    title: 'The Quanta Podcast',
    author: 'Quanta Magazine',
    category: 'science',
    description:
      'Illuminating breakthroughs in physics, mathematics, theoretical computer science, and biology.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/af/75/fd/af75fd08-a5ac-c9ec-4db2-75a8c389c626/mza_8169013872055066152.jpg/600x600bb.jpg',
    feedUrl: 'https://quantapodcast.quantamagazine.org/',
    accentColor: '#06B6D4',
    episodeCount: 118,
    rating: '4.9',
  },
  {
    id: 'show-huberman',
    title: 'Huberman Lab',
    author: 'Dr. Andrew Huberman',
    category: 'science',
    description:
      'Science-based tools for everyday life, neuroscience of focus, sleep cycles, and auditory perception.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/9a/d3/19/9ad31912-0b5a-a16e-2d7c-9fd074698b9c/mza_8994222203629500925.jpg/600x600bb.jpg',
    feedUrl: 'https://feeds.megaphone.fm/hubermanlab',
    accentColor: '#14B8A6',
    episodeCount: 248,
    rating: '4.9',
  },
  {
    id: 'show-conan',
    title: "Conan O'Brien Needs A Friend",
    author: 'Team Coco & Earwolf',
    category: 'comedy',
    description:
      'Unfiltered, laugh-out-loud conversations with comedians, filmmakers, and musicians.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/c6/02/8a/c6028ab7-bffd-db83-53e4-34a4ea9bef21/mza_16944101310108746053.jpg/600x600bb.jpg',
    feedUrl: 'https://feeds.simplecast.com/dHoohVNH',
    accentColor: '#F97316',
    episodeCount: 332,
    rating: '4.9',
  },
  {
    id: 'show-daily',
    title: 'The Daily',
    author: 'The New York Times',
    category: 'news',
    description:
      'Twenty minutes a day, five days a week, exploring the biggest stories shaping global culture and technology.',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/ab/64/66/ab6466a9-9a7d-e20e-7a3d-bc5be37d29ce/mza_15084852813176276273.jpg/600x600bb.jpg',
    feedUrl: 'https://feeds.simplecast.com/Sl5CSM3S',
    accentColor: '#EC4899',
    episodeCount: 2140,
    rating: '4.7',
  },
];

export const FIXTURE_EPISODES_BY_SHOW: Readonly<Record<string, readonly Episode[]>> = {
  'show-syntax': [
    {
      id: 'ep-syntax-842',
      showId: 'show-syntax',
      showTitle: 'Syntax - Tasty Web Dev Treats',
      title: '842: Vue 3 Custom Renderers & Zero-DOM Native UI',
      description:
        'How Vue 3 Single File Components compile straight into SharedArrayBuffer command rings with Rust layout engines and 90Hz Choreographer animations.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[0]!.artworkUrl,
      durationSec: 2640,
      publishedAt: '2026-12-20',
      episodeNumber: 842,
      accentColor: '#F59E0B',
    },
    {
      id: 'ep-syntax-841',
      showId: 'show-syntax',
      showTitle: 'Syntax - Tasty Web Dev Treats',
      title: '841: CSS Grid Subgrid & Layout Performance on Mobile',
      description:
        'Practical patterns for nested horizontal carousels, sticky mini-players, and zero-jank virtualized RecyclerView lists.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[0]!.artworkUrl,
      durationSec: 1985,
      publishedAt: '2026-12-17',
      episodeNumber: 841,
      accentColor: '#F59E0B',
    },
    {
      id: 'ep-syntax-840',
      showId: 'show-syntax',
      showTitle: 'Syntax - Tasty Web Dev Treats',
      title: '840: Vite 8, Rolldown & Instant HMR',
      description:
        'Unpacking Vite 8 native bundler speedups and how plugin pipelines handle custom frameworks cleanly.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[0]!.artworkUrl,
      durationSec: 2310,
      publishedAt: '2026-12-14',
      episodeNumber: 840,
      accentColor: '#F59E0B',
    },
  ],
  'show-darknet': [
    {
      id: 'ep-darknet-154',
      showId: 'show-darknet',
      showTitle: 'Darknet Diaries',
      title: 'Ep 154: The Hardware Implant Mystery',
      description:
        'An anomaly in firmware telemetry leads a hardware security team down a continent-spanning supply chain trail.',
      audioUrl: 'https://ice2.somafm.com/defcon-256-mp3',
      artworkUrl: FIXTURE_SHOWS[1]!.artworkUrl,
      durationSec: 3420,
      publishedAt: '2026-12-18',
      episodeNumber: 154,
      accentColor: '#F43F5E',
    },
    {
      id: 'ep-darknet-153',
      showId: 'show-darknet',
      showTitle: 'Darknet Diaries',
      title: 'Ep 153: Operation Zero-Click',
      description:
        'Inside the race to patch a mobile baseband parser vulnerability discovered in the wild.',
      audioUrl: 'https://ice2.somafm.com/defcon-256-mp3',
      artworkUrl: FIXTURE_SHOWS[1]!.artworkUrl,
      durationSec: 3180,
      publishedAt: '2026-12-04',
      episodeNumber: 153,
      accentColor: '#F43F5E',
    },
  ],
  'show-99pi': [
    {
      id: 'ep-99pi-612',
      showId: 'show-99pi',
      showTitle: '99% Invisible',
      title: '612: Sound of the Subway',
      description:
        'How acoustic engineers design station chimes and tactile feedback cues for millions of commuters.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[2]!.artworkUrl,
      durationSec: 2150,
      publishedAt: '2026-12-19',
      episodeNumber: 612,
      accentColor: '#A855F7',
    },
    {
      id: 'ep-99pi-611',
      showId: 'show-99pi',
      showTitle: '99% Invisible',
      title: '611: Modular Wayfinding',
      description: 'Why airport signage grids stay readable even at a dead sprint.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[2]!.artworkUrl,
      durationSec: 1840,
      publishedAt: '2026-12-12',
      episodeNumber: 611,
      accentColor: '#A855F7',
    },
  ],
  'show-waveform': [
    {
      id: 'ep-waveform-274',
      showId: 'show-waveform',
      showTitle: 'Waveform: The MKBHD Podcast',
      title: '120Hz Android Rendering & Battery Life',
      description:
        'Testing frame pacing, VRR panels, and native layout engines on flagship phones.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[3]!.artworkUrl,
      durationSec: 3650,
      publishedAt: '2026-12-21',
      episodeNumber: 274,
      accentColor: '#38BDF8',
    },
  ],
  'show-acquired': [
    {
      id: 'ep-acquired-189',
      showId: 'show-acquired',
      showTitle: 'Acquired',
      title: 'TSMC: The Silicon Foundry Era',
      description:
        'Tracing extreme ultraviolet lithography and the economics of leading-edge semiconductor manufacturing.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[4]!.artworkUrl,
      durationSec: 7200,
      publishedAt: '2026-12-15',
      episodeNumber: 189,
      accentColor: '#10B981',
    },
  ],
  'show-science': [
    {
      id: 'ep-science-118',
      showId: 'show-science',
      showTitle: 'The Quanta Podcast',
      title: 'Why Error-Correcting Codes Keep Scaling',
      description:
        'New algebraic geometry codes push fault-tolerant quantum memories closer to practical thresholds.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[5]!.artworkUrl,
      durationSec: 1620,
      publishedAt: '2026-12-16',
      episodeNumber: 118,
      accentColor: '#06B6D4',
    },
  ],
  'show-huberman': [
    {
      id: 'ep-huberman-248',
      showId: 'show-huberman',
      showTitle: 'Huberman Lab',
      title: 'The Science of Acoustic Focus & Deep Work',
      description:
        'How binaural rhythms, ambient soundscapes, and ultradian cycles sharpen attention.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[6]!.artworkUrl,
      durationSec: 4410,
      publishedAt: '2026-12-19',
      episodeNumber: 248,
      accentColor: '#14B8A6',
    },
  ],
  'show-conan': [
    {
      id: 'ep-conan-332',
      showId: 'show-conan',
      showTitle: "Conan O'Brien Needs A Friend",
      title: 'Studio Banter & Holiday Stories',
      description: 'Conan, Sona, and Matt swap behind-the-scenes stories from live studio recordings.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[7]!.artworkUrl,
      durationSec: 2940,
      publishedAt: '2026-12-18',
      episodeNumber: 332,
      accentColor: '#F97316',
    },
  ],
  'show-daily': [
    {
      id: 'ep-daily-2140',
      showId: 'show-daily',
      showTitle: 'The Daily',
      title: 'The Next Wave of Mobile Computing',
      description: 'Reporting on on-device neural engines and native cross-platform frameworks.',
      audioUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
      artworkUrl: FIXTURE_SHOWS[8]!.artworkUrl,
      durationSec: 1440,
      publishedAt: '2026-12-22',
      episodeNumber: 2140,
      accentColor: '#EC4899',
    },
  ],
};

export const FIXTURE_RADIO_STATIONS: readonly RadioStation[] = [
  {
    id: 'somafm-groovesalad',
    name: 'SomaFM Groove Salad',
    genre: 'Ambient / Chillout',
    country: 'US',
    bitrateKbps: 256,
    streamUrl: 'https://ice2.somafm.com/groovesalad-256-mp3',
    artworkUrl: 'https://somafm.com/img3/groovesalad-400.jpg',
    accentColor: '#10B981',
    nowPlaying: 'Tycho — Awake (Ambient Mix)',
  },
  {
    id: 'somafm-defcon',
    name: 'SomaFM DEF CON Radio',
    genre: 'Electronic / Hacker',
    country: 'US',
    bitrateKbps: 256,
    streamUrl: 'https://ice2.somafm.com/defcon-256-mp3',
    artworkUrl: 'https://somafm.com/img3/defcon-400.jpg',
    accentColor: '#F43F5E',
    nowPlaying: 'Access To Arasaka — Geosyn',
  },
  {
    id: 'somafm-spacestation',
    name: 'SomaFM Space Station',
    genre: 'Spaced-out Electronica',
    country: 'US',
    bitrateKbps: 128,
    streamUrl: 'https://ice2.somafm.com/spacestation-128-mp3',
    artworkUrl: 'https://somafm.com/img3/spacestation-400.jpg',
    accentColor: '#38BDF8',
    nowPlaying: 'Carbon Based Lifeforms — Interloper',
  },
  {
    id: 'somafm-lush',
    name: 'SomaFM Lush',
    genre: 'Sensuous / Mellow Vocals',
    country: 'US',
    bitrateKbps: 128,
    streamUrl: 'https://ice2.somafm.com/lush-128-mp3',
    artworkUrl: 'https://somafm.com/img3/lush-400.jpg',
    accentColor: '#EC4899',
    nowPlaying: 'Zero 7 — Destiny (Studio Edit)',
  },
  {
    id: 'somafm-vaporwaves',
    name: 'SomaFM Vaporwaves',
    genre: 'Synthwave / Outrun',
    country: 'US',
    bitrateKbps: 128,
    streamUrl: 'https://ice2.somafm.com/vaporwaves-128-mp3',
    artworkUrl: 'https://somafm.com/img3/vaporwaves-400.jpg',
    accentColor: '#8B5CF6',
    nowPlaying: 'The Midnight — Sunset',
  },
];

export const SAMPLE_RSS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Syntax - Tasty Web Dev Treats</title>
    <itunes:image href="https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/14/0a/50/140a50d8-f974-6542-e6d5-8362701cde23/mza_16091458091864441720.jpeg/600x600bb.jpg" />
    <item>
      <guid>rss-ep-900</guid>
      <title><![CDATA[900: NativeScript Next & Vue SFC Architecture]]></title>
      <description><![CDATA[Deep dive into <p>real SFC compilation</p> and zero-DOM native layout.]]></description>
      <enclosure url="https://cdn.example.com/syntax-900.mp3" length="42000000" type="audio/mpeg" />
      <itunes:duration>01:02:15</itunes:duration>
      <pubDate>Tue, 22 Dec 2026 14:00:00 GMT</pubDate>
    </item>
    <item>
      <guid>rss-ep-899</guid>
      <title>899: Scoped Styles &amp; Virtualized Lists</title>
      <description>Fast lists with RecyclerView and Vue scoped slots.</description>
      <enclosure url="https://cdn.example.com/syntax-899.mp3" length="31000000" type="audio/mpeg" />
      <itunes:duration>32:45</itunes:duration>
      <pubDate>Fri, 18 Dec 2026 14:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

export function getAllFixtureEpisodes(): Episode[] {
  const out: Episode[] = [];
  for (const list of Object.values(FIXTURE_EPISODES_BY_SHOW)) {
    out.push(...list);
  }
  return out.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
