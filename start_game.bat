@echo off
title Kampus Kombat Server
echo Starting Kampus Kombat at http://localhost:8000 ...
start "" "http://localhost:8000"
python -m http.server 8000
