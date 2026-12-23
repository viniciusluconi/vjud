"""Cuts the web's own Inter (static/public/static/fonts, SIL OFL 1.1) into the weights the app uses.

iOS does not read WOFF2 and React Native picks a font by its PostScript name, so each weight becomes a TTF called
Inter-<Weight>. Run it only when the web changes the font: `pip install fonttools brotli && python3 scripts/gerar-fontes.py`.
"""
import shutil
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

APP = Path(__file__).resolve().parent.parent
WEB = APP.parent / "static/public/static/fonts"
OUTPUT = APP / "assets/fonts"

FONTS = [
    ("Inter-Variable.woff2", "Regular", 400),
    ("Inter-Variable.woff2", "Medium", 500),
    ("Inter-Variable.woff2", "SemiBold", 600),
    ("Inter-Variable.woff2", "Bold", 700),
    ("Inter-Italic-Variable.woff2", "Italic", 400),
    ("Inter-Italic-Variable.woff2", "BoldItalic", 700),
]


def cut(source, style, weight):
    font = instantiateVariableFont(TTFont(WEB / source), {"wght": weight}, inplace=True)
    font.flavor = None
    postscript = f"Inter-{style}"
    names = font["name"]
    for record in list(names.names):
        # The variable font's own family names would make iOS treat every weight as the same font.
        if record.nameID in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
            names.removeNames(nameID=record.nameID)
    for name_id, text in ((1, f"Inter {style}"), (2, "Regular"), (3, postscript), (4, f"Inter {style}"), (6, postscript),
                          (16, "Inter"), (17, style)):
        names.setName(text, name_id, 3, 1, 0x409)
        names.setName(text, name_id, 1, 0, 0)
    font["OS/2"].usWeightClass = weight
    font.save(OUTPUT / f"{postscript}.ttf")


OUTPUT.mkdir(parents=True, exist_ok=True)
for item in FONTS:
    cut(*item)
shutil.copy(WEB / "Inter-OFL.txt", OUTPUT / "Inter-OFL.txt")
