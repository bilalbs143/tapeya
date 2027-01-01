# File picking and uploads (client)

Every file a user sends from the app (`client/`: iPhone, Android, web) takes one route:

```
screen ── pickFiles(rule) ──► native picker ──► File ──► RTK Query mutation ──► sendForm ──► API
          shared/files        Android: FilePickerPlugin                        shared/files
                              iPhone:  WebKit
```

ESLint refuses `<input type="file">`, `new FormData` and `new XMLHttpRequest` anywhere else in `src`.

## Using it

```ts
import { FILE_RULES, pickFiles, toFormData } from "@/shared/files";

const { files, problem } = await pickFiles(FILE_RULES.postPhoto); // from a tap, or within a second of one
if (problem) return setError(problem.message);
if (!files.length) return; // the user closed the picker
```

Send it with `body: toFormData({ photo: files[0], caption })` in an endpoint. `baseApi` passes every `FormData` body to
`sendForm`. Preview with `useObjectUrl(file)`, which frees the URL by itself.

| Part                | Contract                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pickFiles(rule)`   | Resolves `{ files, problem }`, never throws. Files are standard `File`s, already checked and readable. One bad file refuses the whole pick. A new pick cancels an open one.    |
| `FileRule`          | `types`, `label` (for messages), `maxMb?`, `multiple?`. `FILE_RULES` holds the app's rules; keep them in step with the Laravel request named beside each.                      |
| `problem.code`      | `wrong_type`, `too_large`, `empty`, `unreadable`, `camera_denied`, `no_app`. `problem.message` is ready to show.                                                               |
| `sendForm(options)` | Resolves `{ data }` or `{ error }` in RTK Query's shape. Takes `signal` (cancel) and `onProgress`. Gives up after 60 s without movement, not counting time the app was paused. |

`sendForm` never retries by itself: a lost reply does not mean the server did nothing, and a retried post would appear
twice. Reels retry in their own code, because their upload can be resumed safely.

A new kind of file needs a rule in `fileRules.ts`, and its extension in `TYPE_BY_EXTENSION`.

## Why the browser's file input still carries the file

It is the only way into a WebView that gives JavaScript a `File` backed by the disk. Passing files over the Capacitor
bridge means base64, and `convertFileSrc` on iPhone loads whole ranges into memory; a 100 MB video would crash weak
phones. So the input stays as the carrier, in one place, and the native side controls what goes into it.

## Android

`FilePickerPlugin` answers the input in place of Capacitor's own handler.

- **Sources** (`FileSources`): gallery (system photo picker, or `GET_CONTENT` without one), camera, files. No storage
  permission is needed. Camera permission is asked for only when the user taps Take Photo or Record Video.
- **Copies** (`PickedFileCopies`): the "last modified" time of a picked file can move after the pick. The WebView then
  takes the file for changed and refuses to read it ("We could not read this video from your phone"). We hand over a
  copy of our own. If copying fails, takes over 60 s or would leave under 200 MB free, the original is passed on: it still
  works on most phones, and `pickFiles` checks that it can be read.
- **Clean-up**: copies are deleted when the app starts, and after 6 hours in an app that stays open. Never sooner, as an
  upload may be reading one.
- **App closed behind the picker** (`InterruptedPick`): the pick is kept and handed to the restarted app.

## iPhone

WebKit already offers Photo Library, Take Photo or Video and Choose File, turns HEIC into JPEG, and gives the page a
private copy. Replacing it is only possible from iOS 18.4, and would mean two behaviours to maintain.

WebKit never deletes its copies, so `PickedFileCopies` in `AppBridgeViewController.swift` does when the app starts.

## What was migrated

| Screen                            | Rule                                                            |
| --------------------------------- | --------------------------------------------------------------- |
| Create post                       | `postPhoto`                                                     |
| Create reel                       | `REEL_VIDEO_RULE` (size and length limits come from the server) |
| Edit profile                      | `photo`                                                         |
| Go live thumbnail                 | `photo`                                                         |
| Start match                       | `photo`                                                         |
| Interest form: picture, documents | `photo`, `document`                                             |
| Support message                   | `supportAttachment`                                             |
| Team logo                         | `teamLogo`                                                      |
| Shop products, brand, category    | `productPhotos`, `shopImage`                                    |

Removed: `FilePickRecoveryPlugin.kt`, `filePickRecovery.ts`, `interest/lib/upload.ts`, `shop/lib/sellerProductImages.ts`.
The app has no chat attachments yet; they would use the same two calls.

Not covered: the older app in `app/` and the web admin in `backoffice/` have their own file inputs.

## Test results (2 January 2027)

Automated: 1,022 client tests, including the rules, picking, cancel, overlap, unreadable files, progress, stalls and
aborts; Android unit tests for the picker requests; ESLint and TypeScript clean.

By hand, on an Android 17 emulator and an iOS 27.3 simulator. A small test page used the real `shared/files` code and
native shell and uploaded to a local server, which compared checksums.

| Case                                           | Android                    | iPhone                                           |
| ---------------------------------------------- | -------------------------- | ------------------------------------------------ |
| Cancel                                         | pass                       | pass                                             |
| One photo from the gallery                     | pass                       | not run alone                                    |
| Several photos                                 | pass                       | pass                                             |
| Camera photo                                   | pass                       | camera opens; the simulator cannot take one      |
| Camera refused                                 | pass, clear message        | not tested: the simulator ignores the permission |
| PDF from files                                 | pass                       | pass                                             |
| 126 MB file, identical after upload            | pass                       | pass                                             |
| Types a screen does not take                   | not offered                | not offered                                      |
| App killed behind the camera                   | pass                       | not tested                                       |
| App killed behind the file browser             | pass                       | not tested                                       |
| Several picks and uploads in a row             | pass                       | pass                                             |
| Old copies deleted at start                    | pass                       | pass                                             |
| New pick while a 1.5 GB copy is still running  | pass                       | not applicable                                   |
| Picker opened 700 ms after the tap             | pass                       | pass                                             |
| 126 MB file recovered after the app was killed | pass, no extra memory seen | not applicable                                   |
| App sent to the background during an upload    | automated test only        | automated test only                              |
| Connection lost during an upload               | automated test only        | automated test only                              |

In the real Android app: a photo picked and previewed in Create Post (not posted), and a reel video recovered after the
app was killed. The other screens were checked by automated tests and types only.

## Known limits

- Uploads do not continue while the phone has the app suspended.
- Only Create Reel restores a pick after Android closes the app. Other screens open as new.
- If the app is killed while the half-height gallery sheet shows, the pick is lost. Android counts the app as visible
  then, and rarely kills it.
- HEIC photos are not accepted on Android; the server does not take them.
- Before iOS 16.4 a closed picker sends no event, so `pickFiles` stays unresolved until the next pick. Do not show a
  spinner while waiting for it.
