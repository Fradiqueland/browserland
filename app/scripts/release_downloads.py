"""Use the same archive names for every Browserland release."""
from pathlib import Path
import shutil
import zipfile


def downloads(packages, tutorial, output):
    if not tutorial.read_bytes().startswith(b'%PDF-'):
        raise ValueError('Missing PDF tutorial')
    names = ('Windows-Setup', 'Windows-Portable', 'Mac-DMG', 'Mac-Portable', 'Mac-Universal')
    targets = []
    for label, src in zip(names, packages, strict=True):
        target = output / f'Browserland-{label}.zip'
        if label == 'Mac-Portable':
            with zipfile.ZipFile(src) as archive:
                if not archive.namelist() or archive.testzip() is not None:
                    raise ValueError('Incomplete Mac portable archive')
            shutil.copyfile(src, target)
        else:
            with zipfile.ZipFile(target, 'x', zipfile.ZIP_STORED) as archive:
                archive.write(src, src.name)
        targets.append(target)
    target = output / 'Browserland-Tutorial.zip'
    with zipfile.ZipFile(target, 'x', zipfile.ZIP_DEFLATED) as archive:
        archive.write(tutorial, 'Browserland-Tutorial.pdf')
    return [*targets, target]


if __name__ == '__main__':
    # Backfill an already verified release without modifying its original files.
    root = Path(__file__).resolve().parents[1]
    source = Path('original')
    suffixes = ('Windows-Setup.exe', 'Windows-Portable.exe', 'mac.dmg', 'Mac-Portable.zip', 'Mac-Universal.pkg')
    downloads([source / ('Browserland-0.22.3-' + suffix) for suffix in suffixes],
              root / 'docs/Browserland-Manual-Multilingue-0.22.0.pdf', Path('downloads'))
