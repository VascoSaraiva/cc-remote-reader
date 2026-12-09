# CC Reader Prototype

Reads a Cartão de Cidadão (ID and address) with the official Autenticação.gov SDK running on a Linux server, while the card stays in a reader on the user's iPad or Mac.

Cards from 2024 on don't store the address: the Autenticação.gov SDK fetches it from AMA through an encrypted exchange with the card, so it needs the card itself. In this prototype the SDK runs on the server against a virtual reader (vsmartcard vpcd), and a reader app on the user's device relays the card's commands.

Main components:

- **Website** (backend + browser page): opens the reader app with a `ccreader://` link, and fills the form with the result.
- **Reader app**: runs on the user's device, asks for the address PIN, and passes card commands between the USB reader and the reader service.
- **Reader service**: runs on a Linux server. Gives the website's backend an API to start reading a card and collect the result, and accepts the reader app's connection.
- **SDK worker**: runs the official Autenticação.gov SDK to read the identity data and the address; the SDK gets the address from AMA.
- **Virtual reader** (vpcd): a fake card reader on the server; what the SDK sends to it goes to the real card through the reader app.

Main flow:

1. The user clicks a button to start reading a card; the backend then asks the reader service for a one-time token.
2. The browser opens the reader app installed on the user's device with `ccreader://read?relay=…&token=…`.
3. The reader app asks for the address PIN, then connects to the reader service (TLS) with the token.
4. The SDK on the server reads the card as if it were plugged into vpcd; the reader app then forwards each command from the SDK to the real card being read on the user's device and sends the card's answer back to the SDK.
5. The SDK fetches the address from AMA; the website's backend collects the result and passes it to the browser, which fills the form.

The address PIN is stored on the user's card, allowing the PIN entered by the user to be verified without ever leaving their device. The SDK sends a dummy address PIN ("0000") to the virtual reader on the server, which the reader app replaces with the actual PIN entered on the user's device before forwarding it to the real card.

## Requirements

Server:

- Linux (amd64 or arm64) with Docker Engine
- A domain whose DNS you manage, for a name like `cc.example.com`
- A TLS certificate and key for that name, from any tool or provider, in `/opt/cc-reader/tls/` as
  `fullchain.pem` and `privkey.pem`, readable by uid 10001 (the container's user). Renewed files are
  picked up within a minute
- Ports: 35990 open to the internet (reader apps), 8091 open to the website's server only
- Outbound HTTPS: the SDK fetches the address from AMA, and the build downloads Debian packages and
  AMA's source
- About 2 GB of free disk and 2 GB of RAM (or swap) to build the image, which compiles AMA's SDK; the
  image is about 300 MB and the running service uses a few tens of MB.

Local tests: a Mac with Docker Desktop, the Xcode command-line tools, Node 20.6 or later and a smart card reader.

## Reader apps

There are two reader apps in this repository.

The Mac app does on a Mac what the iPad app does: it opens from a reading link, asks for the address PIN, relays the card, then quits. `apps/mac/build.sh` builds it into `build/` and registers it for `ccreader://` links.

The iPad app can be tested by opening `apps/ipad/CCReader.xcodeproj` in Xcode.

A real card reading using the iPad app needs an iPad with iPadOS 16 or later, a USB-C smart card reader, and the
deployed service (see [Deployment](#deployment)). The iPad simulator reaches the service running on the Mac, but has no card reader, so it only shows the app screens.

Both apps are built with the relay hosts they accept and a prefix for their app IDs. Set them in `apps/settings.local.xcconfig` (git-ignored), which overrides `apps/settings.xcconfig`:

```
RELAY_HOSTS = cc.example.com
BUNDLE_ID_PREFIX = com.example
```

## Quick local setup

Run these from the repository root. Locally the service needs only a secret: everything else defaults
to plain TCP on localhost.

1. Create the service's `.env` with a new secret, and the demo website's `.env` with the same one:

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

3. Build the Mac reader app:

   ```bash
   bash apps/mac/build.sh
   ```

4. Start the demo website:

   ```bash
   cd web && npm start
   ```

5. Open http://127.0.0.1:8092, click "Ler Cartão de Cidadão" with the card in the reader, and type the address PIN in the Mac app.

You can also quickly test the prototype via: `bash service/test-e2e.sh`.

## Deployment

Testing on an iPad needs the service deployed. The iPad app accepts plain TCP only to itself (localhost), so it can't use the service running on a developer computer: it needs the service at a host in its trusted list, over TLS, with a certificate the iPad trusts, which needs a public domain.

On the server:

1. Clone this repo and, from its root, build the image: `docker build -t cc-reader service`
2. Create `service/.env` from `.env.example`, `chmod 600` it, and set:
   - `API_SECRET`: a new secret (`openssl rand -hex 32`)
   - `API_ALLOWED_IPS`: the website's server IP
   - `RELAY_PUBLIC_URL`: your host, e.g. `tls://cc.example.com:35990`
3. Run it:

   ```sh
   docker run -d --name cc-reader --restart unless-stopped --env-file service/.env \
     -p 8091:8091 -p 35990:35990 -v /opt/cc-reader/tls:/tls:ro \
     --read-only --tmpfs /run:uid=10001,gid=10001 --tmpfs /tmp:uid=10001,gid=10001 \
     --tmpfs /home/ccreader:uid=10001,gid=10001 --cap-drop ALL --security-opt no-new-privileges \
     --memory 512m --pids-limit 256 --log-opt max-size=10m --log-opt max-file=3 cc-reader
   ```

   `docker logs cc-reader` should show `API on https://…` and `relay on tls://…`.
4. Block the API port in the firewall for everyone but the website's server.

   ```sh
   iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 8091 ! -s <website server IP> -j DROP
   ```

   If the log shows the website's server refused as `172.17.0.1`, Docker is hiding real addresses:
   fix that rather than allowing that address.
5. In the website backend's `.env`: `CC_READER_URL=https://cc.example.com:8091` and
   `CC_READER_SECRET` = `API_SECRET`.
6. Put your host in `RELAY_HOSTS` (see [Reader apps](#reader-apps)) and build the reader apps.
