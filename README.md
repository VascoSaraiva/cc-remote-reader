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

## Run the service locally (Docker Desktop)

For local tests, `service/.env` needs only `API_SECRET`: everything else defaults to plain TCP.

```bash
cd service && docker build -t cc-reader .
```

```bash
docker run -d --name cc-reader --env-file .env -p 127.0.0.1:8091:8091 -p 127.0.0.1:35990:35990 cc-reader
```

`docker logs cc-reader` should show `API on http://0.0.0.0:8091` and `relay on tcp://0.0.0.0:35990`.

