# Deployment

cnotes runs as one Docker container behind a reverse proxy, such as Nginx, that handles TLS.

## Running the container

```sh
docker compose up -d --build   # builds the image from this checkout
docker compose logs cnotes     # first start: shows the setup token
```

CI also publishes `ghcr.io/cedernaes/cnotes` from `main`. While the repository is private, pulling it
needs `docker login ghcr.io` with a GitHub token that has `read:packages`.

The server listens on port 3000 and stores everything in `./data`. Settings are environment
variables, see `apps/server/.env.example`.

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
- To restore: stop cnotes, copy a backup to `data/cnotes.sqlite` (remove `cnotes.sqlite-wal` and
  `-shm`), restore `files/` and `secret.key`, start cnotes.
- Settings → Export everything downloads all pages as Markdown with attachments.
