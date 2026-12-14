import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useGetPublicSystemSettingsQuery } from '@/shared/api/systemSettingsApi';
import { APP_PATHS } from '@/shared/config/paths';
import { formatHashtagLabel, mergeCaptionWithHashtags } from '@/shared/lib/hashtags';
import { toast } from '@/shared/ui/toast';

import {
  useAbortReelMultipartMutation,
  useCompleteReelMultipartMutation,
  useCreateReelMutation,
  useDeleteReelMutation,
  useGetReelUploadStatusMutation,
  useInitReelMultipartMutation,
} from '../api/reelsApi';
import {
  CREATE_REEL_CAPTION_MAX,
  CREATE_REEL_STEPS,
  type CreateReelLocationState,
  type CreateReelStep,
  settingInt,
} from '../lib/createReelFlow';
import { captureHtmlVideoFrameJpeg, REEL_THUMB_MAX_EDGE } from '../lib/extractReelPoster';
import { getReelUploadSession, startReelUpload, useReelUploadSession } from '../lib/reelUploadSession';
import { formatReelMaxUploadLabel, validateReelVideoForUpload } from '../lib/reelVideoFormats';
import { useReelPreviewPlayback } from '../lib/useReelPreviewPlayback';

/**
 * Pick → preview → details → multipart upload (session survives navigation).
 * Local still is UI-only for the details thumb; the server poster arrives over
 * `useReelProcessingChannel` after upload.
 */
export function useCreateReelFlow() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as CreateReelLocationState;
  const fileRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const thumbUrlRef = useRef<string | null>(null);
  const thumbGenRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hashRef = useRef<HTMLInputElement>(null);
  const uploadSession = useReelUploadSession();

  const {
    data: publicSettings = [],
    isError: settingsError,
    refetch: refetchSettings,
  } = useGetPublicSystemSettingsQuery();
  const uploadLimits = useMemo(
    () => ({
      maxUploadMb: settingInt(publicSettings, 'reels_max_upload_mb'),
      maxDurationSeconds: settingInt(publicSettings, 'reels_max_duration_seconds'),
      minDurationSeconds: settingInt(publicSettings, 'reels_min_duration_seconds'),
    }),
    [publicSettings]
  );

  const [createReel] = useCreateReelMutation();
  const [initMultipart] = useInitReelMultipartMutation();
  const [completeMultipart] = useCompleteReelMultipartMutation();
  const [abortMultipart] = useAbortReelMultipartMutation();
  const [getUploadStatus] = useGetReelUploadStatusMutation();
  const [deleteReel] = useDeleteReelMutation();

  const [step, setStep] = useState<CreateReelStep>(CREATE_REEL_STEPS.EMPTY);
  const [caption, setCaption] = useState(() => (typeof state.caption === 'string' ? state.caption : state.body) || '');
  const [hashtags, setHashtags] = useState(() => (typeof state.hashtags === 'string' ? state.hashtags : ''));
  const [hashEditing, setHashEditing] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isValidatingFile, setIsValidatingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenRestoreKey, setSeenRestoreKey] = useState<string | null>(null);
  const fromPost = Boolean(state.body || state.caption || state.fromCompose);

  const isBusyPublishing = isStarting || uploadSession.status === 'uploading';

  const limitsHint = useMemo(() => {
    const parts: string[] = [];
    if (uploadLimits.maxDurationSeconds > 0) {
      parts.push(`up to ${uploadLimits.maxDurationSeconds}s`);
    }
    const sizeLabel = formatReelMaxUploadLabel(uploadLimits.maxUploadMb);
    if (sizeLabel) parts.push(`max ${sizeLabel}`);
    return parts.length ? parts.join(' · ') : 'Vertical video looks best · MP4 or MOV';
  }, [uploadLimits]);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const revokeThumbUrl = useCallback(() => {
    if (thumbUrlRef.current) {
      URL.revokeObjectURL(thumbUrlRef.current);
      thumbUrlRef.current = null;
    }
  }, []);

  const openPicker = useCallback(() => {
    if (isBusyPublishing || isValidatingFile) return;
    fileRef.current?.click();
  }, [isBusyPublishing, isValidatingFile]);

  const commitSelectedFile = useCallback(
    (file: File) => {
      revokePreviewUrl();
      revokeThumbUrl();
      thumbGenRef.current += 1;
      setThumbUrl(null);
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setSelectedFile(file);
      setPreviewUrl(nextUrl);
      setStep(CREATE_REEL_STEPS.PREVIEW);
    },
    [revokePreviewUrl, revokeThumbUrl]
  );

  const clearVideo = useCallback(() => {
    revokePreviewUrl();
    revokeThumbUrl();
    thumbGenRef.current += 1;
    setSelectedFile(null);
    setPreviewUrl(null);
    setThumbUrl(null);
  }, [revokePreviewUrl, revokeThumbUrl]);

  useEffect(
    () => () => {
      thumbGenRef.current += 1;
      revokePreviewUrl();
      revokeThumbUrl();
    },
    [revokePreviewUrl, revokeThumbUrl]
  );

  useEffect(() => {
    if (hashEditing) hashRef.current?.focus();
  }, [hashEditing]);

  // Change Video after a scan reject: create page may already be mounted — re-apply draft from nav
  // state during render (not useEffect) so we don't trip react-hooks/set-state-in-effect.
  const draft = (location.state ?? {}) as CreateReelLocationState;
  if (draft.restoreDraft && location.key !== seenRestoreKey) {
    setSeenRestoreKey(location.key);
    setCaption(typeof draft.caption === 'string' ? draft.caption : '');
    setHashtags(typeof draft.hashtags === 'string' ? draft.hashtags : '');
    setError(null);
    setStep(CREATE_REEL_STEPS.EMPTY);
  }

  useEffect(() => {
    if (!(location.state as CreateReelLocationState | null)?.restoreDraft) return;
    navigate(APP_PATHS.createReel, { replace: true, state: {} });
  }, [location.state, navigate]);

  const { issue: previewIssue, retryFromTap: retryPreview } = useReelPreviewPlayback({
    videoRef,
    url: previewUrl,
    active: step === CREATE_REEL_STEPS.PREVIEW,
    file: selectedFile,
  });

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || isBusyPublishing) return;

      setIsValidatingFile(true);
      setError(null);
      try {
        const result = await validateReelVideoForUpload(file, uploadLimits);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        commitSelectedFile(file);
      } finally {
        setIsValidatingFile(false);
      }
    },
    [commitSelectedFile, isBusyPublishing, uploadLimits]
  );

  /**
   * Next never waits: Details opens now. The thumb is taken only from a frame that already
   * exists (drawn synchronously) — never `await play()`, which an undecodable file never
   * settles. No frame → the Details tile shows an icon.
   */
  const goDetails = () => {
    if (isBusyPublishing) return;
    setError(null);
    const video = videoRef.current;
    if (video && previewIssue !== 'failed') {
      thumbGenRef.current += 1;
      const generation = thumbGenRef.current;
      void captureHtmlVideoFrameJpeg(video, REEL_THUMB_MAX_EDGE).then((blob) => {
        if (!blob || generation !== thumbGenRef.current) return;
        revokeThumbUrl();
        const nextThumb = URL.createObjectURL(blob);
        thumbUrlRef.current = nextThumb;
        setThumbUrl(nextThumb);
      });
    }
    setStep(CREATE_REEL_STEPS.DETAILS);
  };

  /** Tap on the preview stage — gesture-backed play() if a WebView still refused muted autoplay. */
  const nudgePreview = () => {
    const video = videoRef.current;
    if (!video || !video.paused || previewIssue === 'failed') return;
    video.play().catch(() => {
      /* Background retry loop keeps trying; nothing to show. */
    });
  };

  const handlePublish = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedFile || isBusyPublishing) return;
    if (getReelUploadSession().status === 'uploading') {
      toast({
        title: 'Another Reel Is Still Uploading…',
        description: 'Wait for it to finish, then post this one.',
        tone: 'error',
      });
      return;
    }

    setIsStarting(true);
    setError(null);

    const file = selectedFile;
    const postCaption = mergeCaptionWithHashtags(caption, hashtags) || undefined;

    const started = startReelUpload({
      file,
      caption: postCaption,
      draft: { caption, hashtags },
      limits: uploadLimits,
      mutations: {
        createReel,
        initMultipart,
        completeMultipart,
        getUploadStatus,
        abortMultipart,
        deleteReel,
      },
    });

    setIsStarting(false);

    if (!started) {
      toast({
        title: 'Another Reel Is Still Uploading…',
        description: 'Wait for it to finish, then post this one.',
        tone: 'error',
      });
      return;
    }

    // Upload continues in the session dialog; clear the create form so the user can leave.
    clearVideo();
    setCaption('');
    setHashtags('');
    setStep(CREATE_REEL_STEPS.EMPTY);
  };

  const onBack =
    step === CREATE_REEL_STEPS.EMPTY
      ? () => navigate(APP_PATHS.create)
      : () => {
          if (isBusyPublishing) return;
          if (step === CREATE_REEL_STEPS.DETAILS) {
            setError(null);
            setStep(CREATE_REEL_STEPS.PREVIEW);
            return;
          }
          clearVideo();
          setError(null);
          setStep(CREATE_REEL_STEPS.EMPTY);
        };

  const chromeTitle =
    step === CREATE_REEL_STEPS.EMPTY ? 'New Reel' : step === CREATE_REEL_STEPS.PREVIEW ? 'Preview' : 'Details';
  const hashLabel = hashtags ? formatHashtagLabel(hashtags) : 'Hashtags';

  return {
    fileRef,
    videoRef,
    hashRef,
    uploadSession,
    settingsError,
    refetchSettings,
    step,
    setStep,
    caption,
    setCaption,
    hashtags,
    setHashtags,
    hashEditing,
    setHashEditing,
    selectedFile,
    previewUrl,
    thumbUrl,
    previewIssue,
    retryPreview,
    nudgePreview,
    isValidatingFile,
    error,
    fromPost,
    isBusyPublishing,
    limitsHint,
    openPicker,
    handleFileChange,
    goDetails,
    handlePublish,
    onBack,
    chromeTitle,
    hashLabel,
    captionMax: CREATE_REEL_CAPTION_MAX,
    steps: CREATE_REEL_STEPS,
  };
}
