# Faster reel uploads

Uploading starts when the user taps Post, never earlier (decided 2 January 2027). Two things make it faster after that.

```
before: part 1 → part 2 → part 3 → part 4 → server joins them → whole video to B2 → done
now:    part 1 ┐
        part 2 ├ together → part 4 → B2 joins the parts it already has → done
        part 3 ┘   each part goes on to B2 as soon as the phone has its answer
```

## Three parts at a time (app, `publishReel.ts`)

- Three parts travel together, so the line is not idle while the server answers each one.
- After a dropped connection it goes on with one part at a time, which has the best chance on a weak network.
- When one part is refused, the others are cut off and the user sees the error at once.
- Retry, Try Again and resume work as before: only parts the server does not have are sent.

## Parts go on to storage at once (API, `ReelPartForwarder`)

- After answering the phone, the same PHP request copies the part to a B2 multipart upload. No new queue or Supervisor
  program.
- `complete` sends what is still missing and tells B2 to join the parts.
- The parts stay on our disk until the reel is stored. If B2 refuses anything, the server joins the parts and stores the
  whole video, as it did before.
- If only B2's answer got lost, the stored video is found by its key and not stored a second time.
- A video shorter than one part (5 MB) is stored in one go, as before.
- Abort, a new upload for the same reel and the 24 h purge cancel the B2 upload, because B2 charges for parts of unfinished uploads.

The files on disk are now the list of received parts. Before, two parts arriving together could lose one in the cache.

## Release

1. Deploy the API first. With the old API, parts sent together can get lost. Apps already on phones work with the new API
   and get the faster finish too.
2. Then release the app.
3. Recommended on the B2 bucket: a lifecycle rule that cancels unfinished large files after 2 days, as a safety net.

Parts are kept on the API server's own disk, as before, so this needs one API server (or a shared disk).

## Later, only if slow connections still need it

Shrink large videos on the phone before sending (Media3 Transformer on Android, AVFoundation on iPhone).
