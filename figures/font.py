"""Make site/fonts/literata.woff2 from a Literata variable font.

    python3 figures/font.py path/to/literata-var.woff2

Keeps the weights and optical sizes that the site's pages use. Needs fonttools
and brotli. The source is PhilMaps' src/assets/fonts/literata-var.woff2.
"""
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

OUT = Path(__file__).resolve().parent.parent / "site" / "fonts" / "literata.woff2"

font = instancer.instantiateVariableFont(
    TTFont(sys.argv[1]), {"wght": (400, 650), "opsz": (14, 60)}
)
font.flavor = "woff2"
font.save(OUT)
print(OUT, OUT.stat().st_size)
