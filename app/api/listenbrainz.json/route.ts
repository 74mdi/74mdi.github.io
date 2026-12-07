import { content } from '../../../src/content';

export const dynamic = 'force-static';

type ListenBrainzTrack = {
  track_name?: string;
  artist_name?: string;
  release_name?: string;
  recording_mbid?: string;
  additional_info?: { recording_mbid?: string };
};

type Listen = {
  playing_now?: boolean;
  track_metadata?: ListenBrainzTrack;
};

function musicBrainzUrl(entity: 'artist' | 'recording' | 'release', mbid: string | undefined, query: string) {
  return mbid
    ? `https://musicbrainz.org/${entity}/${encodeURIComponent(mbid)}`
    : `https://musicbrainz.org/search?query=${encodeURIComponent(query)}&type=${entity}&method=indexed`;
}

async function fetchListenBrainz(path: string) {
  const response = await fetch(`https://api.listenbrainz.org${path}`, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': '7amdi-site/1.0 (https://7amdi.is-a.dev/)' },
  });
  if (!response.ok) throw new Error(`ListenBrainz ${path} returned HTTP ${response.status}`);
  return response.json();
}

export async function GET() {
  const user = encodeURIComponent(content.listenbrainz.user);
  const range = encodeURIComponent(content.listenbrainz.range);
  const base = `/1/stats/user/${user}`;

  try {
    const [artistData, trackData, albumData, playingData] = await Promise.all([
      fetchListenBrainz(`${base}/artists?range=${range}&count=8`),
      fetchListenBrainz(`${base}/recordings?range=${range}&count=8`),
      fetchListenBrainz(`${base}/releases?range=${range}&count=8`),
      fetchListenBrainz(`/1/user/${user}/playing-now`),
    ]);

    const artists = Array.isArray(artistData?.payload?.artists)
      ? artistData.payload.artists.map((artist: { artist_name: string; artist_mbid?: string; listen_count: number }) => ({
          name: artist.artist_name,
          playcount: String(artist.listen_count),
          url: musicBrainzUrl('artist', artist.artist_mbid, artist.artist_name),
        }))
      : [];
    const songs = Array.isArray(trackData?.payload?.recordings)
      ? trackData.payload.recordings.map((track: { track_name: string; artist_name?: string; recording_mbid?: string; listen_count: number }) => ({
          name: track.track_name,
          detail: track.artist_name ?? '',
          playcount: String(track.listen_count),
          url: musicBrainzUrl('recording', track.recording_mbid, `${track.track_name} ${track.artist_name ?? ''}`),
        }))
      : [];
    const albums = Array.isArray(albumData?.payload?.releases)
      ? albumData.payload.releases.map((album: { release_name: string; artist_name?: string; release_mbid?: string; listen_count: number }) => ({
          name: album.release_name,
          detail: album.artist_name ?? '',
          playcount: String(album.listen_count),
          url: musicBrainzUrl('release', album.release_mbid, `${album.release_name} ${album.artist_name ?? ''}`),
        }))
      : [];

    const currentListen = playingData?.payload?.listens?.find((listen: Listen) => listen.playing_now) as Listen | undefined;
    const track = currentListen?.track_metadata;
    const nowPlaying = track?.track_name
      ? {
          name: track.track_name,
          artist: track.artist_name ?? '',
          album: track.release_name ?? '',
          image: '',
          url: musicBrainzUrl(
            'recording',
            track.recording_mbid ?? track.additional_info?.recording_mbid,
            `${track.track_name} ${track.artist_name ?? ''}`,
          ),
          nowPlaying: true,
          playedAt: '',
        }
      : null;

    return Response.json(
      { artists, songs, albums, nowPlaying },
      { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch (error) {
    console.error('[ListenBrainz]', error instanceof Error ? error.message : 'Chart request failed');
    return Response.json({ error: 'ListenBrainz data is unavailable' });
  }
}
