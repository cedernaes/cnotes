# Deployment

cnotes runs as one Docker container behind a reverse proxy, such as Nginx, that handles TLS.

## Running the container

The server listens on port 3000 and stores everything in `/data` inside the container, which
Compose mounts from `./data` next to `compose.yaml`. Settings are environment variables, see
`src/backend/.env.example`. The image already sets `PORT`, `DATA_DIR` and `WEB_ROOT`, so leave those
out.

### With the published image

CI publishes the image `ghcr.io/cedernaes/cnotes:latest` from `main`, so the server doesn't need a
checkout. Make a folder for cnotes and put this `compose.yaml` in it:

```yaml
services:
  cnotes:
    image: ghcr.io/cedernaes/cnotes:latest
    restart: unless-stopped
    ports:
      # Only reachable from the host; Nginx proxies to it.
      - "127.0.0.1:3000:3000"
    environment:
      # Address of Nginx as seen from the container, so logs and rate limits see real client IPs.
      TRUST_PROXY: "172.16.0.0/12"
      LOG_LEVEL: info
      # Optional, see src/backend/.env.example:
      # CNOTES_SETUP_TOKEN: choose-a-token-for-the-first-account
      # BACKUP_HOUR: "3"
      # BACKUP_KEEP: "14"
    volumes:
      - ./data:/data
```

Then, in that folder:

```sh
docker compose up -d
docker compose logs cnotes   # first start: shows the setup token
```

To update to the latest image:

```sh
docker compose pull
docker compose up -d
```

### From a checkout

The `compose.yaml` in this repository builds the image from the checkout:

```sh
docker compose up -d --build   # also after a git pull, to rebuild
docker compose logs cnotes     # first start: shows the setup token
```

### When Nginx runs in a container

`127.0.0.1:3000` is only reachable from the host itself. If Nginx runs in a container of its own,
publish the port on all interfaces instead:

```yaml
ports:
  - "3000:3000"
```

Then point Nginx at the host's Docker bridge address, usually `http://172.17.0.1:3000`. Port 3000
is now also reachable from your local network, over plain HTTP.

In a checkout, make this change in a `compose.override.yaml` next to `compose.yaml`. Compose reads
it automatically, and `git pull` leaves it alone. The `!override` tag (Compose 2.24.4 or later)
replaces the port list instead of adding to it:

```yaml
services:
  cnotes:
    ports: !override
      - "3000:3000"
```

## Nginx

An example site for cnotes on its own subdomain. Put your TLS settings where marked. The proxy
needs to upgrade WebSocket connections on `/sync` (live sync) and accept request bodies up to 50 MB
(photo and file uploads).

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    http2 on;
    server_name notes.example.se;

    # ssl_certificate     /etc/letsencrypt/live/notes.example.se/fullchain.pem;
    # ssl_certificate_key /etc/letsencrypt/live/notes.example.se/privkey.pem;

    # Photo and file uploads
    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Live sync (WebSocket)
    location /sync {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;
    }
}
```

## Backups

- The database is backed up every day into `data/backups/` (14 kept by default).
- Copy `data/backups/`, `data/files/` and `data/secret.key` off the server, for example with restic
  or rclone. `secret.key` is needed to read the two-factor secrets; without it, people set up
  two-factor again.
- Pages are deleted permanently, with their photos and files, 30 days after someone deletes them.
  Backups from before that still have the page, but its photos and files only if you copy `data/files/`
  without removing what has disappeared from the server.
- To restore: stop cnotes, copy a backup to `data/cnotes.sqlite` (remove `cnotes.sqlite-wal` and
  `-shm`), restore `files/` and `secret.key`, start cnotes.
- Settings → Export everything downloads all pages as Markdown with attachments. Each file
  starts with YAML front matter: title, icon, pinned, archived, and who created and updated it when.
