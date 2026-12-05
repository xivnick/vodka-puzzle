"""Check independent web-host observations and recover the hosted puzzle project."""
import argparse
import concurrent.futures
import datetime
import fcntl
import http.client
import json
import os
from pathlib import Path
import runpy
import subprocess

PROJECT_PATH = '/v1/projects/hlhrzbylbwebtoytmmpd'
STATE_DIR = Path.home() / '.local/state/vodka-puzzle/recovery'
HOST_LOGS = '/home/xivnick/vodka-puzzle/diagnostics/health-logs'
MONITOR = Path(__file__).with_name('monitor-request-health.py')


def management(token, method, path):
    connection = http.client.HTTPSConnection('api.supabase.com', timeout=12)
    try:
        connection.request(method, path, headers={'Authorization': 'Bearer ' + token})
        response = connection.getresponse()
        return response.status, response.read(8192) if method == 'GET' else b''
    finally:
        connection.close()


def observations(now):
    days = ((now - datetime.timedelta(days=1)).date(), now.date())
    files = ' '.join(HOST_LOGS + '/' + str(day) + '.jsonl' for day in days)
    command = 'for file in ' + files + '; do if test -r "$file"; then tail -n 6 "$file"; fi; done'
    result = subprocess.run(
        ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
         'xivnick@xivnick.me', command],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=15, check=True,
    )
    rows = []
    for line in result.stdout.splitlines():
        try:
            record = json.loads(line)
            at = datetime.datetime.fromisoformat(record['at'])
            if record['kind'] == 'server_health' and at <= now:
                rows.append((at, {item['endpoint']: item for item in record['samples']}))
        except (KeyError, ValueError):
            continue
    rows.sort(key=lambda row: row[0])
    return rows


def consecutive(rows, now, count, predicate):
    recent = rows[-count:]
    return len(recent) == count and (now - recent[-1][0]).total_seconds() <= 105 and all(
        45 <= (right[0] - left[0]).total_seconds() <= 90 for left, right in zip(recent, recent[1:])
    ) and all(predicate(samples) for _, samples in recent)


def healthy(samples):
    return all(samples.get(name, {}).get('status') == 200 for name in ('site', 'auth', 'database'))


def failing(samples):
    def unavailable(item):
        return item.get('error') == 'timeout' or 500 <= item.get('status', 0) <= 599

    return samples.get('site', {}).get('status') == 200 and all(
        unavailable(samples.get(name, {})) for name in ('auth', 'database')
    )


def confirm_outage():
    monitor = runpy.run_path(str(MONITOR))
    api, probe = monitor['API'], monitor['probe']
    checks = [
        ('site', 'https://puzzle.xivnick.me/diagnostics/ping.json', None),
        ('auth', api + '/auth/v1/health', None),
        ('database', api + '/rest/v1/rpc/daily_sudoku_summary', {}),
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        return failing({sample['endpoint']: sample for sample in pool.map(lambda args: probe(*args), checks)})


def run(now, rows, directory, token_file, check_only):
    state_file = directory / 'state.json'
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    at = int(now.timestamp())

    def save():
        tmp = state_file.with_suffix('.tmp')
        with tmp.open('w') as stream:
            json.dump(state, stream)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp, state_file)

    def event(name, **details):
        with (directory / 'events.jsonl').open('a') as stream:
            stream.write(json.dumps(dict(at=now.isoformat(), event=name, **details)) + '\n')

    if check_only:
        status, body = management(token_file.read_text().strip(), 'GET', PROJECT_PATH)
        project = json.loads(body).get('name') if status == 200 else None
        print('Management HTTP {}, project {}, latest samples {}'.format(
            status, project, {name: item['status'] for name, item in rows[-1][1].items() if 'status' in item} if rows else {}))
        if status != 200 or project != 'vodka-puzzle' or not consecutive(rows, now, 1, healthy):
            raise SystemExit(1)
        return

    if 'attempt_at' in state:
        if consecutive(rows, now, 2, healthy) and rows[-2][0].timestamp() >= state['attempt_at']:
            event('recovered')
            state.pop('attempt_at')
            state.pop('overdue', None)
            save()
        elif at - state['attempt_at'] >= 900 and not state.get('overdue'):
            event('recovery_overdue')
            state['overdue'] = True
            save()
        return
    if (not consecutive(rows, now, 5, failing) or at - state.get('last_attempt_at', 0) < 3600
            or at - state.get('last_check_at', 0) < 300):
        return
    state['last_check_at'] = at
    save()
    try:
        token = token_file.read_text().strip()
        status, body = management(token, 'GET', PROJECT_PATH)
        project_status = json.loads(body).get('status') if status == 200 else None
    except (OSError, ValueError, http.client.HTTPException):
        event('management_check_failed')
        return
    if project_status not in ('ACTIVE_HEALTHY', 'ACTIVE_UNHEALTHY'):
        event('restart_skipped', http=status, project_status=project_status)
        return
    if not confirm_outage():
        event('restart_skipped_after_recheck')
        return

    # Write before sending. A lost response must not trigger another restart.
    state.update(attempt_at=at, last_attempt_at=at)
    save()
    event('restart_requested')
    try:
        status, _ = management(token, 'POST', PROJECT_PATH + '/restart')
    except (OSError, http.client.HTTPException):
        event('restart_outcome_unknown')
        return
    event('restart_accepted' if status == 200 else 'restart_rejected', http=status)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--token-file', type=Path, default=Path.home() / '.supabase/access-token')
    parser.add_argument('--check', action='store_true', help='check read access and live probes without restarting')
    args = parser.parse_args()
    os.umask(0o077)
    STATE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (STATE_DIR / 'recovery.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        rows = observations(datetime.datetime.now(datetime.timezone.utc))
        run(datetime.datetime.now(datetime.timezone.utc), rows, STATE_DIR, args.token_file, args.check)


if __name__ == '__main__':
    main()
