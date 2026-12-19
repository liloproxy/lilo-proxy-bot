#!/usr/bin/env python3
"""Trigger the Worker's scheduled handler every 5 minutes on a fixed cadence.
Wrangler/Miniflare exposes /__scheduled for local cron simulation.
The Worker itself holds a cron lock, so overlapping triggers are harmless."""
import time, urllib.request, urllib.parse
URL = "http://127.0.0.1:8787/cdn-cgi/local/scheduled?" + urllib.parse.urlencode({"cron": "*/5 * * * *"})
def trigger():
    try:
        with urllib.request.urlopen(URL, timeout=240) as r:
            print(f"cron trigger HTTP {r.status}", flush=True)
    except Exception as e:
        print(f"cron triggered (response: {type(e).__name__})", flush=True)
if __name__ == "__main__":
    time.sleep(20)
    next_run = time.monotonic()
    while True:
        trigger()
        next_run += 5 * 60
        time.sleep(max(5, next_run - time.monotonic()))
