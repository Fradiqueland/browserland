"""Use the same archive names for every Browserland release."""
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
