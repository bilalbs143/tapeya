import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

export type LiveStreamStatus = 'idle' | 'starting' | 'live' | 'ended' | 'error';

export interface LiveStreamRow {
  id: number;
  match_id: number | null;
  owner_user_id?: number | null;
  title: string | null;
  description: string | null;
  streaming_url: string | null;
  provider: string;
  status: LiveStreamStatus;
  ads_allowed?: boolean;
  provider_stream_id: string | null;
  provider_playback_id: string | null;
  youtube_stream_key_id?: number | null;
  embed_url: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string | null;
}

export interface StreamIngestCredentials {
  rtmp_url: string;
  stream_key: string;
  backup_rtmp_url: string | null;
}

export interface LiveStreamOwnerSummary {
  id: number;
  name: string | null;
  nickname: string | null;
  email: string | null;
  phone: string | null;
}

export interface LiveStreamPlayback {
  mode: 'iframe' | 'hls';
  url?: string;
  embed_url?: string;
  embed_id?: string | null;
}

export interface LiveStreamPayload {
  stream: LiveStreamRow | null;
  ingest: StreamIngestCredentials | null;
  thumbnail_url: string | null;
  has_custom_thumbnail?: boolean;
  watching_count?: number;
  playback?: LiveStreamPlayback | null;
  owner?: LiveStreamOwnerSummary | null;
}

export type LiveStreamProvider = 'external' | 'youtube';

export interface CreateStandaloneStreamBody {
  provider?: LiveStreamProvider;
  title: string;
  description?: string | null;
  streaming_url?: string | null;
  privacy?: 'public' | 'unlisted';
  /** Required when provider is youtube. */
  youtube_stream_key_id?: number;
}

export interface CreateMatchLinkedStreamBody {
  title?: string;
  privacy?: 'public' | 'unlisted';
  /** Required when the match uses the youtube provider. */
  youtube_stream_key_id?: number;
}

/** Admin-managed reusable YouTube RTMP key. `in_use` = live/starting session. */
export interface YoutubeStreamKey {
  id: number;
  title: string;
  is_active: boolean;
  in_use: boolean;
  in_use_by: { id: number; title: string | null; status: LiveStreamStatus } | null;
  created_at: string | null;
}

export interface YoutubeStreamKeyDetail extends YoutubeStreamKey {
  ingest: StreamIngestCredentials;
}

export interface LiveStreamListItem {
  id: number;
  title: string | null;
  description: string | null;
  streaming_url: string | null;
  status: LiveStreamStatus;
  provider: string;
  match_id: number | null;
  started_at: string | null;
  ended_at?: string | null;
  created_at?: string | null;
  /** Set only for self-serve mobile broadcasts (LIVE_STREAM_MOBILE_BROADCAST.md) — null for admin-created rows. */
  owner_user_id?: number | null;
  /** Authenticated Reverb presence members; populated for live/starting rows. */
  watching_count?: number;
}

export interface PaginatedLiveStreams {
  data: LiveStreamListItem[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
}

@Injectable({ providedIn: 'root' })
export class LiveStreamService {
  private readonly http = inject(HttpClient);

  public listStreams(params: Record<string, string | number> = {}): Observable<PaginatedLiveStreams> {
    return this.http.get<PaginatedLiveStreams>('v1/admin/live-streams', { params });
  }

  public createStandaloneStream(body: CreateStandaloneStreamBody): Observable<LiveStreamPayload> {
    return this.http.post<{ data: LiveStreamPayload }>('v1/admin/live-streams', body).pipe(map((res) => res.data));
  }

  public setupYoutubeStream(
    streamId: number,
    body: {
      title?: string;
      description?: string | null;
      privacy?: 'public' | 'unlisted';
      streaming_url?: string | null;
      youtube_stream_key_id: number;
    }
  ): Observable<LiveStreamPayload> {
    return this.http
      .post<{ data: LiveStreamPayload }>(`v1/admin/live-streams/${streamId}/setup`, body)
      .pipe(map((res) => res.data));
  }

  public getStreamById(streamId: number): Observable<LiveStreamPayload> {
    return this.http.get<{ data: LiveStreamPayload }>(`v1/admin/live-streams/${streamId}`).pipe(map((res) => res.data));
  }

  public updateStream(
    streamId: number,
    body: Partial<Pick<LiveStreamRow, 'title' | 'description' | 'streaming_url' | 'status'>>
  ): Observable<LiveStreamRow> {
    return this.http.patch<{ data: LiveStreamRow }>(`v1/admin/live-streams/${streamId}`, body).pipe(map((res) => res.data));
  }

  public startStream(streamId: number): Observable<{ status: LiveStreamStatus }> {
    return this.http
      .post<{ data: { status: LiveStreamStatus } }>(`v1/admin/live-streams/${streamId}/start`, {})
      .pipe(map((res) => res.data));
  }

  public endStreamById(streamId: number): Observable<{ status: string }> {
    return this.http.post<{ data: { status: string } }>(`v1/admin/live-streams/${streamId}/end`, {}).pipe(map((res) => res.data));
  }

  public deleteStreamById(streamId: number): Observable<void> {
    return this.http.delete<void>(`v1/admin/live-streams/${streamId}`);
  }

  public syncStreamById(streamId: number): Observable<{ status: LiveStreamStatus }> {
    return this.http
      .post<{ data: { status: LiveStreamStatus } }>(`v1/admin/live-streams/${streamId}/sync`, {})
      .pipe(map((res) => res.data));
  }

  public getStreamForMatch(matchId: number): Observable<LiveStreamPayload> {
    return this.http.get<{ data: LiveStreamPayload }>(`v1/admin/matches/${matchId}/stream`).pipe(map((res) => res.data));
  }

  public getStream(matchId: number): Observable<LiveStreamPayload> {
    return this.getStreamForMatch(matchId);
  }

  public createStreamForMatch(matchId: number, body: CreateMatchLinkedStreamBody = {}): Observable<LiveStreamPayload> {
    return this.http.post<{ data: LiveStreamPayload }>(`v1/admin/matches/${matchId}/stream`, body).pipe(map((res) => res.data));
  }

  public createStream(matchId: number, body: CreateMatchLinkedStreamBody = {}): Observable<LiveStreamPayload> {
    return this.createStreamForMatch(matchId, body);
  }

  public endStreamForMatch(matchId: number): Observable<{ status: string }> {
    return this.http
      .post<{ data: { status: string } }>(`v1/admin/matches/${matchId}/stream/end`, {})
      .pipe(map((res) => res.data));
  }

  public endStream(matchId: number): Observable<{ status: string }> {
    return this.endStreamForMatch(matchId);
  }

  public deleteStreamForMatch(matchId: number): Observable<void> {
    return this.http.delete<void>(`v1/admin/matches/${matchId}/stream`);
  }

  public deleteStream(matchId: number): Observable<void> {
    return this.deleteStreamForMatch(matchId);
  }

  public syncStreamForMatch(matchId: number): Observable<{ status: LiveStreamStatus }> {
    return this.http
      .post<{ data: { status: LiveStreamStatus } }>(`v1/admin/matches/${matchId}/stream/sync`, {})
      .pipe(map((res) => res.data));
  }

  public syncStream(matchId: number): Observable<{ status: LiveStreamStatus }> {
    return this.syncStreamForMatch(matchId);
  }

  // ── Reusable YouTube stream keys ──────────────────────────────────────────

  public listYoutubeStreamKeys(params: Record<string, string | number> = { all: 1 }): Observable<YoutubeStreamKey[]> {
    return this.http.get<{ data: YoutubeStreamKey[] }>('v1/admin/youtube-stream-keys', { params }).pipe(map((res) => res.data));
  }

  public listYoutubeStreamKeysPaged(
    params: Record<string, string | number> = {}
  ): Observable<{ data: YoutubeStreamKey[]; meta?: PaginatedLiveStreams['meta'] }> {
    return this.http.get<{ data: YoutubeStreamKey[]; meta?: PaginatedLiveStreams['meta'] }>('v1/admin/youtube-stream-keys', {
      params,
    });
  }

  public createYoutubeStreamKey(title: string): Observable<YoutubeStreamKeyDetail> {
    return this.http
      .post<{ data: YoutubeStreamKeyDetail }>('v1/admin/youtube-stream-keys', { title })
      .pipe(map((res) => res.data));
  }

  public getYoutubeStreamKey(keyId: number): Observable<YoutubeStreamKeyDetail> {
    return this.http.get<{ data: YoutubeStreamKeyDetail }>(`v1/admin/youtube-stream-keys/${keyId}`).pipe(map((res) => res.data));
  }

  public updateYoutubeStreamKey(keyId: number, body: { title?: string; is_active?: boolean }): Observable<YoutubeStreamKey> {
    return this.http
      .patch<{ data: YoutubeStreamKey }>(`v1/admin/youtube-stream-keys/${keyId}`, body)
      .pipe(map((res) => res.data));
  }
}
