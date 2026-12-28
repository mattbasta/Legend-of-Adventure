# Deployment

The game runs on Daddy (the homelab server), managed by Coolify. Pushing to
`master` on GitHub deploys it.

```
git push origin master
  -> GitHub push webhook
  -> https://coolify.mattbasta.com/webhooks/source/github/events/manual
  -> Coolify on Daddy clones master and builds docker-compose.yml
  -> Traefik routes https://<name>.daddy.mattbasta.com to the new container
```

This is the same trigger Sigma uses. The Cloudflare tunnel already forwards
that webhook path, and `*.daddy.mattbasta.com` is already a DNS wildcard, so
neither needs a change. Sigma uses Coolify's Dockerfile build pack and keeps its
settings in the Coolify UI. This repo uses the Docker Compose build pack, so its
settings are in `docker-compose.yml`.

## Files

| File                 | What                                                            |
| -------------------- | --------------------------------------------------------------- |
| `Dockerfile`         | builds the client bundle, then a runtime image without dev deps |
| `docker-compose.yml` | the service Coolify runs: environment, port, healthcheck        |
| `.dockerignore`      | keeps `legacy/`, tests and docs out of the build context        |

## First-time setup

Coolify reads the compose file from GitHub, so it has to be on `master` first.

1. **Create the app.** In Daddy's Coolify, add a **Public Repository** resource:
   - Repository: `https://github.com/mattbasta/Legend-of-Adventure`
   - Branch: `master`
   - Build pack: **Docker Compose**
   - Base directory: `/`
   - Compose location: `/docker-compose.yml`

   The repo is public, so it does not need the deploy key that Sigma has.

2. **Set the domain** for the `legend-of-adventure` service, for example
   `https://loa.daddy.mattbasta.com`. Coolify generates the Traefik routes and
   the certificate. It takes the container port from `expose`.

3. **Optional environment variables**, all with working defaults:

   | Variable                | Default | Purpose                                                      |
   | ----------------------- | ------- | ------------------------------------------------------------ |
   | `NPM_REGISTRY`          | npmjs   | `http://100.90.106.21:4873` builds through Daddy's npm cache |
   | `LOG_LEVEL`             | `info`  | pino log level                                               |
   | `MAX_CONNECTED_PLAYERS` | `256`   | connections past this are refused                            |

4. **Deploy once by hand** and check that the game loads.

5. **Connect the webhook.** In the app's Webhooks page in Coolify, set a GitHub
   webhook secret. Then add a webhook in this repo's GitHub settings:
   - Payload URL:
     `https://coolify.mattbasta.com/webhooks/source/github/events/manual`
   - Content type: `application/json`
   - Secret: the same value
   - Events: just the push event

   Auto Deploy must be on in the app's Advanced settings (it is by default).

6. **Push to `master`** and check that a deployment starts in Coolify. If none
   does, look at Recent Deliveries on the GitHub webhook.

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
fixed seeds, so the world itself stays the same. The client does not reconnect
by itself; players have to reload the page.

## Running the container locally

```bash
docker build -t legend-of-adventure .
docker run --rm -p 8080:8080 legend-of-adventure
```
