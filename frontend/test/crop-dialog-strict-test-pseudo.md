# Bug #208: uploading a profile picture does nothing in the dev app (frontend)

(The crop dialog is rendered on its own inside React's `<StrictMode>`, as `next dev` does. jsdom has no object URLs, so `URL.createObjectURL` hands out a new `blob:N` each call and `URL.revokeObjectURL` is a spy. No test calls a backend service.)

## The crop dialog under StrictMode (`app/profile/components/crop-dialog.tsx`)
- While the dialog is open, the picture it shows should not have had its link revoked
- After the dialog closes, the link of the picture it showed should be revoked
- After the dialog closes, every link it made should be revoked (none leak)
