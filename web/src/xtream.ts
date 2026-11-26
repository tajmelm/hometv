/** Films and series from an Xtream provider, fetched through the add-on. */

export interface XtreamLogin {
  server: string;
  username: string;
  password: string;
}

export interface XCategory {
  category_id: string;
  category_name: string;
}

export interface XVod {
  stream_id: number | string;
  name: string;
  stream_icon?: string;
  category_id?: string;
  rating?: string | number;
  container_extension?: string;
}

export interface XSeries {
  series_id: number | string;
  name: string;
  cover?: string;
  category_id?: string;
  rating?: string | number;
  releaseDate?: string;
  plot?: string;
}

export interface XEpisode {
  id: string | number;
  episode_num: number | string;
  title?: string;
  container_extension?: string;
  season?: number | string;
  info?: { duration_secs?: number; duration?: string; plot?: string; movie_image?: string };
}

export interface XVodInfo {
  info?: {
    plot?: string;
    genre?: string;
    releasedate?: string;
    duration?: string;
    duration_secs?: number;
    rating?: string | number;
    cover_big?: string;
    movie_image?: string;
  };
}

export interface XSeriesInfo {
  info?: { name?: string; cover?: string; plot?: string; genre?: string; releaseDate?: string; rating?: string | number };
  episodes?: Record<string, XEpisode[]> | XEpisode[][];
}

export interface Episode {
  id: string;
  season: number;
  episode: number;
  title: string;
  ext: string;
  durationSecs?: number;
  plot?: string;
}

export interface SeriesNews {
  id: string;
  name: string;
  cover?: string;
  /** When the add-on first saw the series (ms, 0 = already there at the start). */
  first: number;
  /** Provider's last change of the series (ms, 0 = unknown). */
  modified: number;
}

export class XtreamClient {
  constructor(
    private server: string,
    private token: string,
  ) {}

  private call<T>(playlistId: string, params: Record<string, string>): Promise<T> {
    const qs = Object.keys(params)
      .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
      .join('&');
    return fetch(this.server + '/api/v1/xtream/' + encodeURIComponent(playlistId) + '?' + qs, {
      headers: { Authorization: 'Bearer ' + this.token },
    }).then((r) =>
      r.json().then((j) => {
        if (!r.ok) throw new Error((j && j.error) || 'Fehler ' + r.status);
        return j as T;
      }),
    );
  }

  /** New series and series with new episodes, tracked by the add-on. */
  news(pid: string): Promise<SeriesNews[]> {
    return fetch(this.server + '/api/v1/news/' + encodeURIComponent(pid), {
      headers: { Authorization: 'Bearer ' + this.token },
    }).then((r) =>
      r.json().then((j) => {
        if (!r.ok) throw new Error((j && j.error) || 'Fehler ' + r.status);
        return ((j && j.items) || []) as SeriesNews[];
      }),
    );
  }

  vodCategories(pid: string): Promise<XCategory[]> {
    return this.call<XCategory[]>(pid, { action: 'get_vod_categories' }).then(asArray);
  }

  /** All films of the provider (for the global search). */
  allVod(pid: string): Promise<XVod[]> {
    return this.call<XVod[]>(pid, { action: 'get_vod_streams' }).then(asArray);
  }

  /** All series of the provider (for the global search). */
  allSeries(pid: string): Promise<XSeries[]> {
    return this.call<XSeries[]>(pid, { action: 'get_series' }).then(asArray);
  }

  vodStreams(pid: string, categoryId: string): Promise<XVod[]> {
    return this.call<XVod[]>(pid, { action: 'get_vod_streams', category_id: categoryId }).then(asArray);
  }

  vodInfo(pid: string, vodId: string): Promise<XVodInfo> {
    return this.call<XVodInfo>(pid, { action: 'get_vod_info', vod_id: vodId });
  }

  seriesCategories(pid: string): Promise<XCategory[]> {
    return this.call<XCategory[]>(pid, { action: 'get_series_categories' }).then(asArray);
  }

  series(pid: string, categoryId: string): Promise<XSeries[]> {
    return this.call<XSeries[]>(pid, { action: 'get_series', category_id: categoryId }).then(asArray);
  }

  seriesInfo(pid: string, seriesId: string): Promise<{ info: XSeriesInfo['info']; episodes: Episode[] }> {
    return this.call<XSeriesInfo>(pid, { action: 'get_series_info', series_id: seriesId }).then((res) => ({
      info: res.info || {},
      episodes: normalizeEpisodes(res.episodes),
    }));
  }
}

function asArray<T>(v: T[]): T[] {
  // Some providers answer with {} or an error object instead of an empty list.
  return Array.isArray(v) ? v : [];
}

/** Providers return episodes either keyed by season or as nested arrays. */
export function normalizeEpisodes(raw: XSeriesInfo['episodes']): Episode[] {
  const out: Episode[] = [];
  if (!raw) return out;
  const groups: [string, XEpisode[]][] = Array.isArray(raw)
    ? raw.map((list, i) => [String(i + 1), list] as [string, XEpisode[]])
    : Object.keys(raw).map((k) => [k, (raw as Record<string, XEpisode[]>)[k]] as [string, XEpisode[]]);
  groups.forEach(([seasonKey, list]) => {
    (list || []).forEach((e) => {
      const season = parseInt(String(e.season != null ? e.season : seasonKey), 10) || 1;
      const num = parseInt(String(e.episode_num), 10) || 0;
      out.push({
        id: String(e.id),
        season,
        episode: num,
        title: e.title || 'Folge ' + num,
        ext: e.container_extension || 'mp4',
        durationSecs: e.info && e.info.duration_secs ? e.info.duration_secs : undefined,
        plot: e.info && e.info.plot,
      });
    });
  });
  return out.sort((a, b) => a.season - b.season || a.episode - b.episode);
}

export function movieUrl(x: XtreamLogin, streamId: string, ext: string): string {
  return x.server + '/movie/' + encodeURIComponent(x.username) + '/' + encodeURIComponent(x.password) + '/' + streamId + '.' + ext;
}

export function episodeUrl(x: XtreamLogin, episodeId: string, ext: string): string {
  return x.server + '/series/' + encodeURIComponent(x.username) + '/' + encodeURIComponent(x.password) + '/' + episodeId + '.' + ext;
}
