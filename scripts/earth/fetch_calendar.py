"""Fetch the hourly ERA5 fields used for the four E53.1 weather days.
Usage: python scripts/earth/fetch_calendar.py path/to/cache
"""
import concurrent.futures
import datetime as dt
import subprocess
from pathlib import Path
import sys
import time
from numcodecs import Blosc

ERA = 'https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3/'
DATES = ('2024-01-11', '2024-03-20', '2024-09-18', '2024-12-21')
HOURS = (0, 6, 9, 12, 18, 24)
FIELDS = ('low_cloud_cover', 'medium_cloud_cover', 'high_cloud_cover', 'total_precipitation',
          '10m_u_component_of_wind', '10m_v_component_of_wind', 'mean_sea_level_pressure',
          '2m_temperature', '2m_dewpoint_temperature', 'cloud_base_height', 'sea_surface_temperature',
          'snow_depth')


def slot(day, hour):
    return (dt.date.fromisoformat(day) - dt.date(1900, 1, 1)).days * 24 + hour


def download(path, url):
    if path.exists():
        return
    for wait in (0, 2, 6):
        time.sleep(wait)
        try:
            raw = subprocess.check_output(['curl', '-gfLsS', '--max-time', '90', url])
            if len(Blosc().decode(raw)) != 721 * 1440 * 4:
                raise ValueError(url)
            path.write_bytes(raw)
            return
        except (ValueError, RuntimeError, subprocess.CalledProcessError) as err:
            print(err, flush=True)
    raise RuntimeError(url)


def fetch(cache, day, h, field):
    stamp = str(slot(day, h))
    download(cache / (field + stamp), ERA + field + '/' + stamp + '.0.0')


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(exist_ok=True, parents=True)
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        jobs = [pool.submit(fetch, folder, d, h, k) for d in DATES for h in HOURS for k in FIELDS]
        for j, job in enumerate(concurrent.futures.as_completed(jobs)):
            job.result()
            if j % 12 == 11:
                print(j + 1, '/', len(jobs), flush=True)
