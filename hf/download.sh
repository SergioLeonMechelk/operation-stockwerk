#!/bin/bash
# Lädt die Higgsfield-Bilder für Operation Stockwerk in diesen Ordner
cd "$(dirname "$0")"
B=https://d8j0ntlcm91z4.cloudfront.net/user_3HRe96dxN6DQh6WW1IhSJxy9bYA
get(){ curl -sSf -o "$1.png" "$B/$2.png" && echo "ok  $1" || echo "FEHLER $1"; }
get keyart  hf_20261213_125407_ec4a0522-c86f-4d2e-bda8-5327ae3b375e
get icon    hf_20261213_125408_b0bbdf94-64f5-4809-9c1e-d2a0e60f3322
get wall    hf_20261213_125409_fdf7399e-6afb-44ac-bcc2-4a444802eb01
get floor   hf_20261213_125408_517bbc18-e07a-4360-984b-e4cc6f20d7a2
get plaster hf_20261213_131558_56d3eb0b-d0a8-4af0-9d46-81c98b1c2660
get ceiling hf_20261213_131557_5f631fbe-37e3-4496-a395-ca57382c7aec
get crate   hf_20261213_131557_b67e41e4-93b4-46c8-8fcf-53e96dc03399
get metal   hf_20261213_131557_03249186-1131-4da0-b242-4e4a06d8fb8a
get sandbag hf_20261213_131558_31ef8f37-f595-4cd7-87c7-8ea9a1344494
get sky     hf_20261213_131558_0c30ff0f-08f0-4eab-b0ca-d2211c7edbca
echo "Fertig."
