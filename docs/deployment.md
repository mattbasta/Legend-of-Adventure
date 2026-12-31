# Deployment

The game runs on Daddy (the homelab server), managed by Coolify. Pushing to
`master` on GitHub deploys it.

```
git push origin master
  -> the daddy-coolify GitHub App notifies Coolify on Daddy
  -> Coolify clones master and builds docker-compose.yml
  -> Traefik routes https://loa.daddy.mattbasta.com to the new container
```

The GitHub App is the same one Scout, Video Reel and the Cove apps deploy
through. It handles the webhook itself, so this repo has none in its GitHub
settings. Don't add one: a second webhook could deploy every push twice.

`*.daddy.mattbasta.com` is a DNS wildcard, and Traefik gets the Let's Encrypt
certificate on its own a minute or two after the first deploy.

## Files

| File                 | What                                                             |
| -------------------- | ---------------------------------------------------------------- |
| `Dockerfile`         | builds the client bundles, then a runtime image without dev deps |
| `docker-compose.yml` | the service Coolify runs: environment, port, healthcheck         |
| `.dockerignore`      | keeps tests and docs out of the build context                    |

## Coolify settings

For recreating the app. Coolify reads the compose file from `master`.

1. Add a **Private Repository (with GitHub App)** resource using
   `daddy-coolify`:
   - Repository: `mattbasta/Legend-of-Adventure`
   - Branch: `master`
   - Build pack: **Docker Compose**
   - Base directory: `/`
   - Compose location: `/docker-compose.yml`

2. Set the `legend-of-adventure` service's domain to
   `https://loa.daddy.mattbasta.com`, with no port. Coolify takes the container
   port from `expose`.

3. Optionally set environment variables. All have working defaults:

   | Variable                | Default | Purpose                                                       |
   | ----------------------- | ------- | ------------------------------------------------------------- |
   | `NPM_REGISTRY`          | npmjs   | `http://100.90.106.21:4873` builds through Daddy's npm cache  |
   | `LOG_LEVEL`             | `info`  | pino log level                                                |
   | `MAX_CONNECTED_PLAYERS` | `256`   | connections past this are refused                             |
   | `MAX_SPECTATORS`        | `256`   | the same for spectators, counted separately. `0` lets none in |

4. Deploy, and leave Auto Deploy on in the Advanced settings.

## Public access

`*.daddy.mattbasta.com` resolves to a Tailscale address, so the game is only
reachable from the tailnet. To open it to the internet as Sigma is, add an
ingress rule to `/home/matt/cloudflared/config.yml` on Daddy, above the
catch-all, and restart `cloudflared`:

```yaml
- hostname: loa.mattbasta.com
  service: https://host.docker.internal:443
  originRequest:
    httpHostHeader: loa.daddy.mattbasta.com
    originServerName: loa.daddy.mattbasta.com
```

The public hostname also needs a proxied DNS record pointing at that tunnel. The
existing `*.mattbasta.com` wildcard goes to a different one (Cove's). See
`docs/dns.md` in the `daddy` repo for why the origin is `https`, and test from
outside the tailnet.

## What a deploy does to players

All game state is in memory. A deploy disconnects everyone (close code 1001) and
resets inventories and the entities in each region. Terrain is generated from
fixed seeds, so the world itself stays the same. The client reconnects by itself
within a few seconds, as a new player in the spawn region.

Spectators get 4001 instead, and do not come back: whoever they were watching is
gone. Their page says that the server is restarting.

## Running the container locally

```bash
docker build -t legend-of-adventure .
docker run --rm -p 8080:8080 legend-of-adventure
```
