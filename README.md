# CC Reader Prototype

Reads a Cartão de Cidadão (ID and address) with the official Autenticação.gov SDK on a Linux server, while the card stays in a reader on the user's iPad or Mac.

Cards from 2024 on don't store the address: the SDK fetches it from AMA through an encrypted exchange with the card. So the SDK runs on the server against a virtual reader (vsmartcard vpcd), and a reader app on the user's device relays the card's commands.

Components:

- **Website**: opens the reader app with a `ccreader://` link and fills its form with the result.
- **Reader app** (iPad or Mac): asks for the address PIN and relays card commands between the USB reader and the service.
- **Reader service** (Linux server): an API for the website's backend, and the socket the reader app connects to.
- **SDK worker**: runs the Autenticação.gov SDK, which reads the ID and gets the address from AMA.
- **Virtual reader** (vpcd): a fake reader on the server, wired to the real card through the reader app.

Flow:

1. The user clicks a button; the website's backend gets a one-time token from the service.
2. The browser opens the reader app with `ccreader://read?relay=…&token=…`.
3. The app asks for the address PIN and connects to the service (TLS) with the token.
4. The SDK reads the card through vpcd; the app forwards each command to the real card and returns its answer.
5. The website's backend collects the result, and the browser fills the form.

The address PIN never leaves the device: the SDK sends a placeholder ("0000"), which the reader app replaces with the typed PIN before it reaches the card.

## Requirements

Server:

- Linux (amd64 or arm64) with Docker Engine
- A domain whose DNS you manage, e.g. `cc.example.com`
- A TLS certificate for it
- Ports: 35990 open to the internet (reader apps), 8091 to the website's server only
- Outbound HTTPS (AMA, and the build's downloads)
- About 2 GB of disk and 2 GB of RAM (or swap) to build the image

Local tests: a Mac with Docker Desktop, the Xcode command-line tools, Node 20.6+ and a smart card reader.

## Reader apps

There are two reader apps in this repository.

The Mac app does on a Mac what the iPad app does: it opens from a reading link, asks for the address PIN, relays the card, then quits. `apps/mac/build.sh` builds it into `build/` and registers it for `ccreader://` links.

The iPad app can be tested by opening `apps/ipad/CCReader.xcodeproj` in Xcode.

A real card reading using the iPad app needs an iPad with iPadOS 16 or later, a USB-C smart card reader, and the
deployed service (see [Deployment](#deployment)). The iPad simulator reaches the service running on the Mac, but has no card reader, so it only shows the app screens.

Both apps only connect to the relay hosts they were built with. Set those, and a prefix for the app IDs, in `apps/settings.local.xcconfig` (git-ignored; overrides `apps/settings.xcconfig`):

```
RELAY_HOSTS = cc.example.com
BUNDLE_ID_PREFIX = com.example
```

## Quick local setup

From the repository root. Locally the service only needs a secret.

1. Create both `.env` files with the same secret:

   ```bash
   echo "API_SECRET=$(openssl rand -hex 32)" > service/.env
   ```

   ```bash
   echo "CC_READER_SECRET=$(grep '^API_SECRET=' service/.env | cut -d= -f2)" > web/.env
   ```

2. Build and start the service:

   ```bash
   docker build -t cc-reader service
   ```

   ```bash
   docker run -d --name cc-reader --env-file service/.env -p 127.0.0.1:8091:8091 -p 127.0.0.1:35990:35990 cc-reader
   ```

3. Build the Mac app:

   ```bash
   bash apps/mac/build.sh
   ```

4. Start the demo website:

   ```bash
   cd web && npm start
   ```

5. Open http://127.0.0.1:8092, click "Ler Cartão de Cidadão" with the card in the reader, and type the PIN in the Mac app.

Or test without the website: `bash service/test-e2e.sh`.

## Deployment

Needed to test on an iPad: the iPad app uses plain TCP only to itself, so it needs the service on a trusted host over TLS, with a certificate the iPad trusts.

On the server, from the repository root:

1. Build the image: `docker build -t cc-reader service`
2. Create `service/.env` from `service/.env.example`, `chmod 600` it, and set:
   - `API_SECRET`: a new secret (`openssl rand -hex 32`)
   - `API_ALLOWED_IPS`: the website's server IP
   - `RELAY_PUBLIC_URL`: e.g. `tls://cc.example.com:35990`
3. Run it:

   ```sh
   docker run -d --name cc-reader --restart unless-stopped --env-file service/.env \
     -p 8091:8091 -p 35990:35990 -v /opt/cc-reader/tls:/tls:ro \
     --read-only --tmpfs /run:uid=10001,gid=10001 --tmpfs /tmp:uid=10001,gid=10001 \
     --tmpfs /home/ccreader:uid=10001,gid=10001 --cap-drop ALL --security-opt no-new-privileges \
     --memory 512m --pids-limit 256 --log-opt max-size=10m --log-opt max-file=3 cc-reader
   ```

   `docker logs cc-reader` should show `API on https://…` and `relay on tls://…`.
4. Allow the API port only from the website's server:

   ```sh
   iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 8091 ! -s <website server IP> -j DROP
   ```

   If the log shows that server as `172.17.0.1`, Docker is hiding real addresses: fix that rather than allowing it.
5. In the website backend's `.env`: `CC_READER_URL=https://cc.example.com:8091` and `CC_READER_SECRET` = `API_SECRET`.
6. Put your host in `RELAY_HOSTS` ([Reader apps](#reader-apps)) and build the apps.
