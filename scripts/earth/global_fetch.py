import requests, time, json, math, os, pathlib, concurrent.futures

sites = [
    ("cape", -33.934, 18.384),
    ("porto", 41.1403, -8.611),
    ("sfo", 37.812, -122.478),
    ("kyoto", 35.008, 135.771),
]


def tile(lat, lon, z):
    n = 2**z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 0.5 * n


def fetch(t):
    key, x, y, z = t
    path = pathlib.Path(f"{key}_{x}_{y}_{z}.tile")
    if path.exists():
        return
    url = (
        json.load(open("planet.json"))["tiles"][0]
        if z == 14
        else "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
    ).format(z=z, x=x, y=y)
    for trial in range(3):
        try:
            r = requests.get(
                url,
                timeout=45,
                headers={
                    "User-Agent": "EarthToSpace-Collioure-demo/1.0 (https://github.com/AbstractOcclusion-gif/ThreeJSCustomLibraries)"
                },
            )
            print(key, x, y, z, r.status_code, len(r.content), flush=True)
            if r.ok:
                path.write_bytes(r.content)
                break
            if r.status_code in (403, 404):
                break
        except Exception as e:
            print(e)
        time.sleep(2 + trial)
    if not path.exists():
        raise RuntimeError("Missing tile " + str(path))
    time.sleep(0.5)


if __name__ == "__main__":
    meta = pathlib.Path("planet.json")
    if not meta.exists():
        response = requests.get("https://tiles.openfreemap.org/planet", timeout=40)
        response.raise_for_status()
        assert response.json()["tiles"]
        meta.write_bytes(response.content)
    tasks = []
    for key, lat, lon in sites:
        for z in [14, 12]:
            cx, cy = tile(lat, lon, z)
            r = 2650 / (40075016 * math.cos(math.radians(lat)) / 2**z)
            for x in range(int(cx - r), int(cx + r) + 1):
                for y in range(int(cy - r), int(cy + r) + 1):
                    tasks.append((key, x, y, z))
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        list(ex.map(fetch, tasks))
