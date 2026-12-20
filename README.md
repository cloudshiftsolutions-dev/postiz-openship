# Postiz (CloudShift Openship)

Self-hosted [Postiz](https://github.com/gitroomhq/postiz-app) for the HP Mini Elite Openship server.

Official runtime images and the Temporal stack come from [gitroomhq/postiz-docker-compose](https://github.com/gitroomhq/postiz-docker-compose). This repo only adapts that stack for Openship: no published database ports, no fixed container names, secrets from environment, and the app listening on port 5000.

Public URL: `https://postiz.app.cloudshiftsolutions.in`
