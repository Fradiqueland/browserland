"""Resolve a compatible Electron release once for the Windows and Mac builds."""
import json
import os
from pathlib import Path
import re
import sys
import urllib.request

package = Path(__file__).resolve().parents[1] / 'package.json'
config = json.loads(package.read_bytes())


def version(value):
    if not re.fullmatch(r'\d+\.\d+\.\d+', value):
        raise ValueError('Unexpected Electron version')
    return tuple(map(int, value.split('.')))


pinned = version(config['config']['electronVersion'])
if sys.argv[1:] == ['resolve']:
    with urllib.request.urlopen('https://releases.electronjs.org/releases.json', timeout=30) as response:
        releases = json.load(response)
    stable = [version(r['version']) for r in releases if re.fullmatch(r'\d+\.\d+\.\d+', r['version'])]
    selected = max([pinned] + [v for v in stable if v[0] == pinned[0]])
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
        print('electron=' + '.'.join(map(str, selected)), file=output)
elif sys.argv[1:] == ['apply']:
    selected = version(os.environ['BROWSERLAND_BUILD_ELECTRON'])
    if selected[0] != pinned[0] or selected < pinned:
        raise ValueError('Unapproved Electron series or downgrade')
    config['config']['electronVersion'] = '.'.join(map(str, selected))
    package.write_bytes((json.dumps(config, ensure_ascii=False, indent=2) + '\n').encode())
else:
    raise SystemExit('Expected resolve or apply')
