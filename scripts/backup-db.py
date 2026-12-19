#!/usr/bin/env python3
"""Daily local D1 sqlite backup with integrity check + rotation (keep 14)."""
import glob, os, sqlite3, sys, time
base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
candidates = [f for f in glob.glob(os.path.join(
    base, '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/*.sqlite'))
    if 'metadata' not in f]
if not candidates:
    print('backup failed: local D1 database not found', file=sys.stderr); sys.exit(1)
src = max(candidates, key=os.path.getsize)
outdir = os.path.join(base, 'backups'); os.makedirs(outdir, exist_ok=True)
dst = os.path.join(outdir, 'lilo-proxy-%s.sqlite' % time.strftime('%Y%m%d-%H%M%S'))
con = sqlite3.connect(f'file:{src}?mode=ro', uri=True)
bak = sqlite3.connect(dst); con.backup(bak)
ok = bak.execute('PRAGMA integrity_check').fetchone()[0]
tables = bak.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table'").fetchone()[0]
bak.close(); con.close()
if ok != 'ok' or tables < 5:
    os.remove(dst)
    print(f'backup failed: integrity={ok} tables={tables}', file=sys.stderr); sys.exit(1)
os.chmod(dst, 0o600)
files = sorted(glob.glob(os.path.join(outdir, 'lilo-proxy-*.sqlite')))
for old in files[:-14]:
    os.remove(old)
print('backup ok', dst, 'tables', tables)
