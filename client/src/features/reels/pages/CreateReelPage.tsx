import { ScreenBar } from '@/shared/layout';

import { CREATE_REEL_STEPS } from '../lib/createReelFlow';
import { CreateReelSteps } from '../ui/CreateReelSteps';
import { useCreateReelFlow } from '../ui/useCreateReelFlow';

/** Create reel — pick → preview → details → multipart upload (session survives navigation). */
export default function CreateReelPage() {
  const {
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
    isValidatingFile,
    error,
    fromPost,
    isBusyPublishing,
    limitsHint,
    openPicker,
    goDetails,
    handlePublish,
    onBack,
    chromeTitle,
    hashLabel,
    captionMax,
  } = useCreateReelFlow();

  const uploadUploading = uploadSession.status === 'uploading';

  return (
    <>
      <CreateReelSteps
        header={
          <ScreenBar
            title={chromeTitle}
            subtitle={step === CREATE_REEL_STEPS.PREVIEW ? 'Preview Before Posting' : 'Upload a Short Clip'}
            onBack={onBack}
          />
        }
        step={step}
        setStep={setStep}
        videoRef={videoRef}
        hashRef={hashRef}
        previewUrl={previewUrl}
        thumbUrl={thumbUrl}
        previewIssue={previewIssue}
        retryPreview={retryPreview}
        selectedFile={selectedFile}
        caption={caption}
        setCaption={setCaption}
        hashtags={hashtags}
        setHashtags={setHashtags}
        hashEditing={hashEditing}
        setHashEditing={setHashEditing}
        hashLabel={hashLabel}
        captionMax={captionMax}
        fromPost={fromPost}
        error={error}
        limitsHint={limitsHint}
        settingsError={settingsError}
        refetchSettings={refetchSettings}
        uploadUploading={uploadUploading}
        isValidatingFile={isValidatingFile}
        isBusyPublishing={isBusyPublishing}
        openPicker={() => void openPicker()}
        goDetails={goDetails}
        handlePublish={(e) => void handlePublish(e)}
      />
    </>
  );
}
