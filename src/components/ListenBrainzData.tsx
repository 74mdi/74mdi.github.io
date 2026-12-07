'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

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

type ListenBrainzData = {
  charts: Charts | null;
  failed: boolean;
  retry: () => void;
};

const ListenBrainzContext = createContext<ListenBrainzData | null>(null);

export function ListenBrainzDataProvider({ children }: { children: ReactNode }) {
  const [charts, setCharts] = useState<Charts | null>(null);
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

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return <ListenBrainzContext.Provider value={{ charts, failed, retry }}>{children}</ListenBrainzContext.Provider>;
}

export function useListenBrainzData() {
  const data = useContext(ListenBrainzContext);
  if (!data) throw new Error('useListenBrainzData must be used inside ListenBrainzDataProvider');
  return data;
}
