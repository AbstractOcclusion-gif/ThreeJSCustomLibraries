"""Rebake the two shipped volume textures offline. Requires NumPy, SciPy, g++ and gzip."""

import os
from pathlib import Path
import subprocess
import sys
import tempfile

tools = Path(__file__).resolve().parent
assets = tools.parents[1] / "assets/weather/cumulus"
assets.mkdir(exist_ok=True, parents=True)


def build(work):
    def run(*cmd, **kw):
        subprocess.run(cmd, check=True, cwd=work, **kw)

    run(sys.executable, tools / "field.py")
    run("g++", "-Ofast", "-fopenmp", tools / "bake.cpp", "-o", "bake")
    with (work / "light.bin").open("wb") as out:
        run("./bake", stdout=out)
    run(sys.executable, tools / "distance.py")
    run(sys.executable, tools / "curl.py")
    with (work / "light.rgba.gz").open("wb") as out:
        run("gzip", "-n", "-6c", "refined.bin", stdout=out)
    os.replace(work / "flow.bin", assets / "flow.rgba")
    os.replace(work / "light.rgba.gz", assets / "light.rgba.gz")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=assets) as tmp:
        build(Path(tmp))
