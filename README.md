# Postiz (CloudShift Openship)

Self-hosted [Postiz](https://github.com/gitroomhq/postiz-app) for the HP Mini Elite Openship server.

Official runtime images and the Temporal stack come from [gitroomhq/postiz-docker-compose](https://github.com/gitroomhq/postiz-docker-compose). This repo only adapts that stack for Openship: no published database ports, no fixed container names, secrets from environment, and the app listening on port 5000.

Public URL: `https://postiz.app.cloudshiftsolutions.in`

Nginx in the all-in-one image listens on container port 5000 and proxies `/api/` to the Nest backend on 3000. Compose pins `PORT=3000` because Openship injects `PORT` from the public container port, which would otherwise make Nest collide with nginx on 5000.

There is no default account. Registration is open (`DISABLE_REGISTRATION=false`). Instagram and Facebook Page use `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` from Openship env. AI keys are not configured yet.

Official Postiz `v2.30.0` still opens Meta login with the old Instagram permission list. Newer Meta apps only support Unified Login, so this repo builds `Dockerfile.postiz` on top of the official image and patches the Instagram provider when `INSTAGRAM_CONFIG_ID` is set. Connect Instagram from **Add Channel → Instagram**, not Instagram (Standalone).

Instagram Unified Login env:

- `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` — Meta app ID and secret
- `INSTAGRAM_CONFIG_ID` — Facebook Login for Business configuration ID
- `INSTAGRAM_FALLBACK_ACCOUNT_IDS` — optional comma-separated Instagram account IDs if Meta login succeeds but the assigned-account list is empty

`INSTAGRAM_APP_ID` is unused on this path.

Meta redirect URIs for this instance:

- Instagram: `https://postiz.app.cloudshiftsolutions.in/integrations/social/instagram`
- Facebook Page: `https://postiz.app.cloudshiftsolutions.in/integrations/social/facebook`
