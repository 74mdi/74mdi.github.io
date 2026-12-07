'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { content } from '../content';

export type NowPlaying = {
  name: string;
  artist: string;
  album: string;
  image: string;
  url: string;
  nowPlaying: boolean;
  playedAt: string;
};
export type ChartItem = { name: string; detail?: string; playcount: string; url: string };
export type Charts = { artists: ChartItem[]; songs: ChartItem[]; albums: ChartItem[]; nowPlaying: NowPlaying | null };

type ListenBrainzListen = {
  playing_now?: boolean;
  track_metadata?: {
    track_name?: string;
    artist_name?: string;
    release_name?: string;
    recording_mbid?: string;
  };
};

type ListenBrainzData = {
  charts: Charts | null;
  failed: boolean;
  retry: () => void;
};

const ListenBrainzContext = createContext<ListenBrainzData | null>(null);

export function ListenBrainzDataProvider({ children }: { children: ReactNode }) {
  const [charts, setCharts] = useState<Charts | null>(null);
  const [liveTrack, setLiveTrack] = useState<NowPlaying | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
    setCharts(null);
    setFailed(false);
    fetch(`${basePath}/api/listenbrainz.json?v=1&retry=${attempt}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('ListenBrainz request failed');
        return response.json();
      })
      .then((data) => {
        if (typeof data?.error === 'string') throw new Error(data.error);
        if (!Array.isArray(data?.artists)) throw new Error('Unexpected ListenBrainz response');
        setCharts({
          artists: data.artists,
          songs: Array.isArray(data.songs) ? data.songs : [],
          albums: Array.isArray(data.albums) ? data.albums : [],
          nowPlaying: data.nowPlaying ?? null,
        });
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const user = encodeURIComponent(content.listenbrainz.user);
    let stopped = false;
    let request: AbortController | undefined;
    let inFlight = false;

    const refresh = async () => {
      if (stopped || inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch(`https://api.listenbrainz.org/1/user/${user}/playing-now`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error(`Playing-now request returned HTTP ${response.status}`);
        const data = await response.json();
        const listen = data?.payload?.listens?.find((item: ListenBrainzListen) => item.playing_now) as ListenBrainzListen | undefined;
        const track = listen?.track_metadata;
        if (!track?.track_name) {
          setLiveTrack(null);
          return;
        }
        const query = encodeURIComponent(`${track.track_name} ${track.artist_name ?? ''}`);
        const url = track.recording_mbid
          ? `https://musicbrainz.org/recording/${encodeURIComponent(track.recording_mbid)}`
          : `https://musicbrainz.org/search?query=${query}&type=recording&method=indexed`;
        setLiveTrack({
          name: track.track_name,
          artist: track.artist_name ?? '',
          album: track.release_name ?? '',
          image: '',
          url,
          nowPlaying: true,
          playedAt: '',
        });
      } catch (error) {
        if (!stopped && error instanceof Error && error.name !== 'AbortError') {
          console.error('[ListenBrainz] Playing-now refresh failed', error);
        }
      } finally {
        if (request === controller) request = undefined;
        inFlight = false;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      } else {
        request?.abort();
      }
    };

    void refresh();
    const interval = window.setInterval(() => void refresh(), 60_000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopped = true;
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const currentCharts = charts && liveTrack !== undefined ? { ...charts, nowPlaying: liveTrack } : charts;
  return <ListenBrainzContext.Provider value={{ charts: currentCharts, failed, retry }}>{children}</ListenBrainzContext.Provider>;
}

export function useListenBrainzData() {
  const data = useContext(ListenBrainzContext);
  if (!data) throw new Error('useListenBrainzData must be used inside ListenBrainzDataProvider');
  return data;
}
