"""Generates res/raw/watchface.xml (Watch Face Format 4).

Usage: python3 gen_watchface.py <output xml>

The landscape is chosen from 36 pre-painted backgrounds (time of day × sky × ground) from the
watch's own weather data; clouds drift with Transform, rain/snow/lightning are animated WebP.
"""
import sys
from xml.sax.saxutils import escape

S = 450

# ---- expressions -------------------------------------------------------------------------
C = "[WEATHER.CONDITION]"
AV = "[WEATHER.IS_AVAILABLE]"
H = "[HOUR_0_23]"
TEMP_C = ("([WEATHER.TEMPERATURE_UNIT] == 2 ? ([WEATHER.TEMPERATURE] - 32) * 5 / 9 "
          ": [WEATHER.TEMPERATURE])")


def any_of(*codes):
    return "(" + " || ".join(f"{C} == {c}" for c in codes) + ")"


# Weather codes: 0 unknown, 1 clear, 2 cloudy, 3 fog, 4 heavy rain, 5 heavy snow, 6 rain, 7 snow,
# 8 sunny, 9 thunderstorm, 10 sleet, 11 light snow, 12 light rain, 13 mist, 14 partly cloudy, 15 windy
SNOWING = any_of(5, 7, 10, 11)

# Time of day. There is no sunrise/sunset source: use day/night now and in the next hour.
# Dawn = the last hour of night, dusk = the last hour of daylight.
IS_DAY = f"({AV} ? [WEATHER.IS_DAY] : ({H} >= 8 && {H} < 16))"
NEXT_KNOWN = f"({AV} && [WEATHER.HOURS.1.IS_AVAILABLE])"
PHASE = {
    "dusk": f"({NEXT_KNOWN} ? ([WEATHER.IS_DAY] && ![WEATHER.HOURS.1.IS_DAY]) : ({H} >= 15 && {H} < 17))",
    "dawn": f"({NEXT_KNOWN} ? (![WEATHER.IS_DAY] && [WEATHER.HOURS.1.IS_DAY]) : ({H} >= 7 && {H} < 9))",
}
PHASE["day"] = f"({IS_DAY} && !{PHASE['dusk']})"
PHASE["night"] = f"(!{IS_DAY} && !{PHASE['dawn']})"

FAMILY = {
    "fair": f"({AV} && {any_of(1, 8, 14, 15)})",
    "dark": f"({AV} && {any_of(3, 9, 13)})",
}
FAMILY["grey"] = f"(!{FAMILY['fair']} && !{FAMILY['dark']})"

FROZEN = f"({AV} && {TEMP_C} <= -2)"
SNOW_COVER = f"({AV} && ({TEMP_C} <= 0 || {SNOWING}))"
GROUND = {
    "frozen": FROZEN,
    "snow": f"(!{FROZEN} && {SNOW_COVER})",
    "bare": f"(!{SNOW_COVER})",
}

NIGHTISH = f"(!{IS_DAY})"         # rain and clouds use their night colours
T = "([SECONDS_IN_DAY] + [MILLISECOND] / 1000.0)"   # smooth seconds for drifting


# ---- small xml helpers -------------------------------------------------------------------
def cond(cases, default=""):
    """cases: list of (expression, xml body). First match wins."""
    exprs = "".join(f'<Expression name="e{i}"><![CDATA[{e}]]></Expression>' for i, (e, _) in enumerate(cases))
    comps = "".join(f'<Compare expression="e{i}">{body}</Compare>' for i, (_, body) in enumerate(cases))
    d = f"<Default>{default}</Default>" if default else ""
    return f"<Condition><Expressions>{exprs}</Expressions>{comps}{d}</Condition>\n"


def image(res, x, y, w, h, extra=""):
    return (f'<PartImage x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}">'
            f'<Image resource="{res}"/>{extra}</PartImage>')


def animated(res, name):
    return (f'<PartAnimatedImage x="0" y="0" width="{S}" height="{S}">'
            f'<AnimationController play="ON_VISIBLE" repeat="TRUE"/>'
            f'<AnimatedImage resource="{res}" format="WEBP"/></PartAnimatedImage>')


def group(name, body, extra=""):
    return f'<Group name="{name}" x="0" y="0" width="{S}" height="{S}">{extra}{body}</Group>\n'


HIDE_IN_AMBIENT = '<Variant mode="AMBIENT" target="alpha" value="0"/>'

# ---- landscape ---------------------------------------------------------------------------
bg_cases = []
for phase in ("dawn", "day", "dusk", "night"):
    for fam in ("fair", "grey", "dark"):
        for g in ("bare", "snow", "frozen"):
            bg_cases.append((f"{PHASE[phase]} && {FAMILY[fam]} && {GROUND[g]}",
                             image(f"bg_{phase}_{fam}_{g}", 0, 0, S, S)))
backgrounds = cond(bg_cases, image("bg_day_grey_bare", 0, 0, S, S))

# ---- clouds ------------------------------------------------------------------------------
CLOUD_W = [0.62 * S, 0.5 * S, 0.42 * S]
# (start offset px, y, speed px/s) per cloud slot
SLOTS = [(30, -10, 7.0), (330, 70, 5.5), (520, 25, 8.5), (160, 125, 6.0), (640, 150, 4.5), (420, -20, 7.5)]


def cloud_set(tone, count, speed, night):
    out = []
    for i in range(count):
        shape = i % 3
        w = CLOUD_W[shape]
        h = w * 0.4
        off, y, v = SLOTS[i]
        span = S + w
        x = f"(({T} * {v * speed:.2f} + {off}) % {span:.0f}) - {w:.0f}"
        out.append(image(f"cloud_{tone}_{'night' if night else 'day'}_{shape}", 0, y, w, h,
                         f'<Transform target="x" value="{escape(x)}"/>'))
    return "".join(out)


CLOUD_SETS = [  # (condition, tone, number of clouds, speed factor)
    (any_of(14), "light", 3, 1.0),
    (any_of(15), "light", 3, 3.0),
    (any_of(3, 13), "light", 2, 0.6),
    (any_of(2, 5, 7, 10, 11, 0), "mid", 5, 1.0),
    (any_of(4, 6, 9, 12), "dark", 6, 1.2),
]
cloud_cases = []
for c, tone, n, sp in CLOUD_SETS:
    for night in (True, False):
        nexpr = NIGHTISH if night else f"!{NIGHTISH}"
        cloud_cases.append((f"{AV} && {c} && {nexpr}", cloud_set(tone, n, sp, night)))
clouds = cond(cloud_cases)

# ---- fog ---------------------------------------------------------------------------------
def fog_set(night):
    tag = "night" if night else "day"
    out = []
    for i, (y, v, w) in enumerate([(0.5 * S, 3.0, 1.15 * S), (0.7 * S, 4.5, 0.9 * S)]):
        h = 0.16 * S
        x = f"(({T} * {v} + {i * 260}) % {S + w:.0f}) - {w:.0f}"
        out.append(image(f"fog_{tag}_{i}", 0, y - h / 2, w, h, f'<Transform target="x" value="{escape(x)}"/>'))
    return "".join(out)


fog = cond([(f"{AV} && {any_of(3, 13)} && {NIGHTISH}", fog_set(True)),
            (f"{AV} && {any_of(3, 13)}", fog_set(False))])

# ---- precipitation -----------------------------------------------------------------------
def rain_pair(kind):
    return cond([(NIGHTISH, animated(f"anim_{kind}_night", kind))], animated(f"anim_{kind}_day", kind))


precip = cond([
    (f"{AV} && {any_of(5)}", animated("anim_snow_heavy", "snow")),
    (f"{AV} && {any_of(7, 10, 11)}", animated("anim_snow_light", "snow")),
    (f"{AV} && {any_of(4)}", rain_pair("rain") + rain_pair("drizzle")),
    (f"{AV} && {any_of(6, 9)}", rain_pair("rain")),
    (f"{AV} && {any_of(12)}", rain_pair("drizzle")),
])
flash = cond([(f"{AV} && {any_of(9)}", animated("anim_flash", "flash"))])

# ---- text --------------------------------------------------------------------------------
DARK_INK, LIGHT_INK, AMBIENT_INK = "#FF25304A", "#FFEFE9DC", "#FFDCDCDC"
HALO_FOR_DARK, HALO_FOR_LIGHT = "#E6FAF7F0", "#B3191E32"
TIME_Y, TIME_H = 72, 100
LINE1_Y, LINE2_Y, LINE_H, LINE_SIZE = 181, 220, 42, 34
PLATE_Y = 165   # soft watercolor patch behind the two lines, for contrast


def glow(halo, radius):
    return (f'<OutGlow color="{halo}" radius="{radius}">', "</OutGlow>") if halo else ("", "")


def clock(ink, halo, size=90):
    # Plain PartText rather than TimeText: only PartText fonts can have a glow.
    g0, g1 = glow(halo, 7)
    tmpl = ('<Template>%s:%s<Parameter expression="[HOUR_0_23_Z]"/>'
            '<Parameter expression="[MINUTE_Z]"/></Template>')
    return (f'<PartText x="25" y="{TIME_Y}" width="400" height="{TIME_H}"><Text align="CENTER">'
            f'<Font family="gelasio" size="{size}" color="{ink}">{g0}{tmpl}{g1}</Font>'
            f'</Text></PartText>')


def line(y, ink, halo, tmpl):
    g0, g1 = glow(halo, 6)
    weight = "SEMI_BOLD" if halo else "NORMAL"
    return (f'<PartText x="20" y="{y}" width="410" height="{LINE_H}"><Text align="CENTER" ellipsis="TRUE">'
            f'<Font family="gelasio_italic" size="{LINE_SIZE}" weight="{weight}" color="{ink}">{g0}{tmpl}{g1}</Font>'
            f'</Text></PartText>')


DATE_TMPL = ('<Template>%s %d %s<Parameter expression="[DAY_OF_WEEK_S]"/>'
             '<Parameter expression="[DAY]"/><Parameter expression="[MONTH_S]"/></Template>')
WEATHER_TMPL = ('<Template>%d°  ·  %s<Parameter expression="[WEATHER.TEMPERATURE]"/>'
                '<Parameter expression="[WEATHER.CONDITION_NAME]"/></Template>')


def texts(ink, halo, plate=None):
    back = image(plate, 25, PLATE_Y, 400, 110) if plate else ""
    with_weather = line(LINE1_Y, ink, halo, DATE_TMPL) + line(LINE2_Y, ink, halo, WEATHER_TMPL)
    return back + cond([(AV, with_weather)], line(LINE1_Y + 18, ink, halo, DATE_TMPL)) + clock(ink, halo)


light_text = f"{PHASE['night']} || {PHASE['dusk']}"
interactive_text = group("text", cond([(light_text, texts(LIGHT_INK, HALO_FOR_LIGHT, "plate_dark"))],
                                      texts(DARK_INK, HALO_FOR_DARK, "plate_light")), HIDE_IN_AMBIENT)
ambient_text = group("text_ambient", texts(AMBIENT_INK, None),
                     '<Variant mode="AMBIENT" target="alpha" value="255"/>').replace(
    '<Group name="text_ambient" x="0" y="0"', '<Group name="text_ambient" alpha="0" x="0" y="0"', 1)

ambient_lines = (f'<PartImage x="0" y="0" width="{S}" height="{S}" alpha="0">'
                 f'<Variant mode="AMBIENT" target="alpha" value="255"/>'
                 f'<Image resource="ambient_lines"/></PartImage>\n')

DEBUG = '<PartText x="60" y="330" width="330" height="60"><Text align="CENTER" maxLines="2"><Font family="SYNC_TO_DEVICE" size="16" color="#FFFF0000"><Template>av=%d err=%d t=%d c=%d day=%d h1=%d<Parameter expression="[WEATHER.IS_AVAILABLE]"/><Parameter expression="[WEATHER.IS_ERROR]"/><Parameter expression="[WEATHER.TEMPERATURE]"/><Parameter expression="[WEATHER.CONDITION]"/><Parameter expression="[WEATHER.IS_DAY]"/><Parameter expression="[WEATHER.HOURS.1.IS_DAY]"/></Template></Font></Text></PartText>' if "--debug" in sys.argv else ""

xml = f"""<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by tools/gen_watchface.py – edit that file, not this one. -->
<WatchFace width="{S}" height="{S}" clipShape="CIRCLE">
<Metadata key="CLOCK_TYPE" value="DIGITAL"/>
<Metadata key="PREVIEW_TIME" value="10:08:32"/>
<Scene backgroundColor="#FF000000">
{group("landscape", backgrounds + clouds + fog + precip + flash, HIDE_IN_AMBIENT)}{ambient_lines}{interactive_text}{ambient_text}{DEBUG}</Scene>
</WatchFace>
"""
# Test mode: --fake=c:7,t:-3,day:1,h1:1,name:Snö replaces the watch's weather with fixed values,
# so every weather type can be checked in the emulator.
fake = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--fake=")), None)
if fake:
    v = dict(kv.split(":", 1) for kv in fake.split(","))
    for src, val in {
        "[WEATHER.IS_AVAILABLE]": "1", "[WEATHER.HOURS.1.IS_AVAILABLE]": "1",
        "[WEATHER.TEMPERATURE_UNIT]": "1", "[WEATHER.CONDITION]": v.get("c", "2"),
        "[WEATHER.TEMPERATURE]": v.get("t", "2"), "[WEATHER.HOURS.1.IS_DAY]": v.get("h1", "1"),
        "[WEATHER.IS_DAY]": v.get("day", "1"),
        "[WEATHER.CONDITION_NAME]": "&quot;" + v.get("name", "Test") + "&quot;",
    }.items():
        xml = xml.replace(src, val)
    if "h" in v:   # fixed hour for the phase fallback
        xml = xml.replace("[HOUR_0_23]", v["h"])
open(sys.argv[1], "w", encoding="utf-8").write(xml)
print(f"wrote {sys.argv[1]} ({len(xml) // 1024} KB)")
