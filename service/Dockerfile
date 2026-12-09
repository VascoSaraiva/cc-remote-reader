# CC reader service: pcscd + vpcd virtual readers + Autenticação.gov SDK + Node.
#
# Builds the Autenticação.gov SDK from AMA's source code, because AMA no longer publishes a Linux
# install package (.deb). PTEID_VERSION picks the release. Update it when AMA releases a new one,
# then rebuild: the address comes from AMA's servers, and an old SDK can stop getting it.
# Only the libraries the worker (ccread) uses are built: no desktop app or plugins.

ARG PTEID_VERSION=v3.16.0

FROM debian:bookworm-slim AS build
ARG PTEID_VERSION

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      g++ make pkg-config git ca-certificates qt5-qmake qtbase5-dev-tools \
      libpcsclite-dev libssl-dev libcurl4-openssl-dev libxerces-c-dev libxml-security-c-dev \
      libzip-dev libopenjp2-7-dev libpng-dev zlib1g-dev libeac-dev \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /src
RUN git clone --depth 1 --branch "$PTEID_VERSION" https://github.com/amagovpt/autenticacao.gov.git

WORKDIR /src/autenticacao.gov/pteid-mw-pt/_src/eidmw
RUN printf '%s\n' \
      'TEMPLATE = subdirs' \
      'CONFIG += ordered' \
      'SUBDIRS = pteid-poppler common dialogs/dialogsQT cardlayer/cardlayer.pro applayer CMD/services/cmdServices.pro eidlib' \
      > sdk.pro \
 && qmake -qt=qt5 sdk.pro PREFIX_DIR=/usr/local \
 && make -j"$(nproc)" \
 && make install \
 && mkdir -p /usr/local/share/certs \
 && cp misc/certs/* /usr/local/share/certs/ \
 && ldconfig

WORKDIR /app
COPY worker/ccread.cpp worker/build.sh ./worker/
RUN sh worker/build.sh

FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      pcscd libpcsclite1 vsmartcard-vpcd nodejs ca-certificates \
      libssl3 libcurl4 libxerces-c3.2 libxml-security-c20 libzip4 libopenjp2-7 libpng16-16 zlib1g libeac3 \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /usr/local/lib/ /usr/local/lib/
COPY --from=build /usr/local/share/certs/ /usr/local/share/certs/
RUN ldconfig

# Only our virtual readers: no USB readers in the container.
RUN rm -f /etc/reader.conf.d/*
COPY docker/vpcd.conf /etc/reader.conf.d/vpcd

WORKDIR /app
COPY --from=build /app/worker/ccread ./worker/ccread
COPY package.json *.js ./
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

RUN groupadd --system --gid 10001 ccreader \
 && useradd --system --uid 10001 --gid ccreader --create-home --home-dir /home/ccreader --shell /usr/sbin/nologin ccreader \
 && install -d -o ccreader -g ccreader /run/pcscd # for runs without --tmpfs /run
USER ccreader

# Inside the container the API listens on all interfaces.
ENV API_HOST=0.0.0.0

EXPOSE 8091 35990
ENTRYPOINT ["/entrypoint.sh"]
