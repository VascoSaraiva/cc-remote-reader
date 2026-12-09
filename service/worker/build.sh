#!/bin/sh
# Builds the SDK worker. Needs the Autenticação.gov middleware installed (headers + libpteidlib), which the official packages put under /usr/local on Linux.
set -e
cd "$(dirname "$0")"
PREFIX="${PTEID_PREFIX:-/usr/local}"
c++ -std=c++17 -O2 -Wall -Wno-overloaded-virtual \
	-I"$PREFIX/include" -L"$PREFIX/lib" -Wl,-rpath,"$PREFIX/lib" \
	ccread.cpp -lpteidlib -o ccread
echo "Built $(pwd)/ccread"
