import requests, time, pathlib, sys


def get(layer, bbox, name):
    p = pathlib.Path(name + ".json")
    if p.exists():
        return
    url = "https://data.geopf.fr/wfs/ows"
    for count in range(3):
        try:
            r = requests.get(
                url,
                params=dict(
                    SERVICE="WFS",
                    VERSION="2.0.0",
                    REQUEST="GetFeature",
                    TYPENAMES="BDTOPO_V3:" + layer,
                    OUTPUTFORMAT="application/json",
                    SRSNAME="EPSG:2154",
                    BBOX=bbox + ",EPSG:2154",
                    COUNT=5000,
                ),
                timeout=65,
            )
            if not r.ok:
                print(r.status_code, r.text[:200])
                time.sleep(3)
                continue
            j = r.json()
            print(layer, name, len(j["features"]), j.get("numberMatched"), len(r.content), flush=True)
            if len(j["features"]) >= 5000:
                raise ValueError("Too many features. Split the WFS query.")
            p.write_bytes(r.content)
            time.sleep(1.1)
            return
        except Exception as e:
            print(e, flush=True)
    raise RuntimeError("Failed to retrieve " + layer)


if __name__ == "__main__":
    for l in [
        "ligne_electrique",
        "pylone",
        "troncon_hydrographique",
        "troncon_de_route",
        "construction_lineaire",
        "surface_hydrographique",
    ]:
        get(l, "703000,6154000,711000,6162000", l)
