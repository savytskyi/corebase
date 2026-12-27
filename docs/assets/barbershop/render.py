#!/usr/bin/env python3
"""Draw barbershop previews and render the Rosewood animation."""

import argparse
import math
import shutil
import struct
import subprocess
import tempfile
import zlib
from dataclasses import dataclass
from pathlib import Path


WIDTH, HEIGHT = 320, 160
SHOP_WIDTH, SHOP_DEPTH = 160, 103
WALL_HEIGHT = 37
HERE = Path(__file__).resolve().parent
FPS = 20
LOOP_FRAMES = FPS * 11

COLORS = {
    "night": "131119", "ink": "28212a", "edge": "48303a", "shadow": "795059",
    "floor": "daae87", "tile": "a86e69", "grout": "b98a76", "fleck": "efd3a3",
    "wall": "ebbc8b", "sidewall": "c88e71", "trim": "ffdfa4", "panel": "813f4c",
    "panelside": "613541", "red": "ad4b57", "lightred": "e77669",
    "wood": "a66952", "wooddark": "744849", "gold": "e4a95c",
    "cream": "fff1cc", "white": "f8eadd", "glass": "759d9d", "glint": "b5d7c6",
    "teal": "477578", "blue": "536781", "green": "4b6755", "leaf": "7c995e",
    "skin": "e7aa7a", "skinshade": "ae6d58", "deep": "8b554a", "violet": "8c637e",
}

THEMES = {
    "rosewood": {
        "pattern": "checker", "door": ("left", 82), "stations": (("back", 49), ("back", 111)),
        "bench": (15, 47, "left"), "desk": (132, 64), "pay": (129, 83), "arrival": (13, 82),
        "window": ("left", 29), "shelf": ("back", 143), "poster": ("back", 79),
        "sign": ("back", 12), "name": "ROSE", "clock": ("left", 9),
        "plant": (149, 28), "chair": "red",
        "colors": {},
    },
    "blue-hour": {
        "pattern": "terrazzo", "door": ("back", 144), "stations": (("left", 23), ("left", 62)),
        "bench": (110, 14, "back"), "desk": (96, 65), "pay": (89, 84), "arrival": (144, 15),
        "window": ("back", 57), "shelf": ("back", 85), "poster": ("left", 88),
        "sign": ("back", 11), "name": "CLIP", "clock": ("back", 110),
        "plant": (130, 65), "chair": "teal",
        "colors": {
            "night": "10151e", "ink": "25283a", "edge": "3a3e52", "shadow": "676780",
            "floor": "b2b1ad", "tile": "9095a4", "grout": "a0a1a5", "fleck": "d5d4bd",
            "wall": "a0b7ad", "sidewall": "728f93", "trim": "d8e1c4", "panel": "476373",
            "panelside": "394b61", "red": "b65966", "lightred": "e98b83",
            "wood": "9d7771", "wooddark": "675268", "gold": "ebb96c",
            "glass": "638597", "glint": "b2d8d1", "teal": "3c7577", "blue": "526582",
            "green": "4b7165", "leaf": "84aa78",
        },
    },
    "juniper": {
        "pattern": "planks", "door": ("back", 109), "stations": (("back", 48), ("left", 53)),
        "bench": (48, 85, "back"), "desk": (132, 48), "pay": (134, 67), "arrival": (109, 16),
        "window": ("back", 77), "shelf": ("back", 146), "poster": ("left", 82),
        "sign": ("back", 10), "name": "TRIM", "clock": ("left", 14),
        "plant": (104, 77), "chair": "green",
        "colors": {
            "night": "171620", "ink": "2c2734", "edge": "534052", "shadow": "815f60",
            "floor": "c99565", "tile": "bd845a", "grout": "9d684e", "fleck": "e5b27b",
            "wall": "d9ad83", "sidewall": "b58170", "trim": "f7d7a2", "panel": "5b735c",
            "panelside": "48584f", "red": "a04d65", "lightred": "db7980",
            "wood": "a26c52", "wooddark": "674751", "gold": "eab360",
            "glass": "779a91", "glint": "b4cdb0", "teal": "51797d",
            "green": "587e59", "leaf": "91a969",
        },
    },
}


class Canvas:
    def __init__(self, colors):
        self.palette = [bytes.fromhex(color) for color in colors.values()]
        self.indices = {color: index for index, color in enumerate(colors)}
        self.rows = [bytearray(WIDTH) for _ in range(HEIGHT)]

    def rect(self, x, y, w, h, color):
        left, right = max(0, x), min(WIDTH, x + w)
        if left >= right:
            return
        pixels = bytes([self.indices[color]]) * (right - left)
        for row in self.rows[max(0, y):min(HEIGHT, y + h)]:
            row[left:right] = pixels

    def dot(self, x, y, color):
        self.rect(x, y, 1, 1, color)

    def line(self, a, b, color):
        x, y = a
        end_x, end_y = b
        dx, dy = abs(end_x - x), -abs(end_y - y)
        sx = 1 if x < end_x else -1
        sy = 1 if y < end_y else -1
        error = dx + dy
        while True:
            self.dot(x, y, color)
            if (x, y) == b:
                break
            step = 2 * error
            if step >= dy:
                error += dy
                x += sx
            if step <= dx:
                error += dx
                y += sy

    def polygon(self, points, color):
        edges = list(zip(points, points[1:] + points[:1]))
        for y in range(min(y for _, y in points), max(y for _, y in points) + 1):
            crossings = sorted(
                x1 + (y - y1) * (x2 - x1) / (y2 - y1)
                for (x1, y1), (x2, y2) in edges
                if min(y1, y2) <= y < max(y1, y2)
            )
            for left, right in zip(crossings[::2], crossings[1::2]):
                self.rect(round(left), y, round(right) - round(left) + 1, 1, color)
        for a, b in edges:
            self.line(a, b, color)

    def sprite(self, x, y, rows, colors, flip=False, coverage=4):
        for dy, row in enumerate(rows):
            for dx, mark in enumerate(row[::-1] if flip else row):
                if mark != "." and (dx + 2 * dy) % 4 < coverage:
                    self.dot(x + dx, y + dy, colors[mark])

    def png(self, path, scale=2):
        def chunk(name, data):
            return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

        raster = []
        for row in self.rows:
            scanline = b"\0" + b"".join(bytes([pixel]) * scale for pixel in row)
            raster.extend([scanline] * scale)
        path.write_bytes(
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH * scale, HEIGHT * scale, 8, 3, 0, 0, 0))
            + chunk(b"PLTE", b"".join(self.palette))
            + chunk(b"IDAT", zlib.compress(b"".join(raster), level=9))
            + chunk(b"IEND", b"")
        )


GLYPHS = {
    "A": ("010", "101", "111", "101", "101"),
    "B": ("110", "101", "110", "101", "110"),
    "C": ("011", "100", "100", "100", "011"),
    "E": ("111", "100", "110", "100", "111"),
    "F": ("111", "100", "110", "100", "100"),
    "G": ("011", "100", "101", "101", "011"),
    "H": ("101", "101", "111", "101", "101"),
    "I": ("111", "010", "010", "010", "111"),
    "L": ("100", "100", "100", "100", "111"),
    "M": ("101", "111", "111", "101", "101"),
    "O": ("010", "101", "101", "101", "010"),
    "P": ("110", "101", "110", "100", "100"),
    "R": ("110", "101", "110", "101", "101"),
    "S": ("011", "100", "010", "001", "110"),
    "T": ("111", "010", "010", "010", "010"),
    "2": ("110", "001", "010", "100", "111"),
    "3": ("110", "001", "010", "001", "110"),
    "5": ("111", "100", "110", "001", "110"),
    "€": ("011", "100", "110", "100", "011"),
    "+": ("000", "010", "111", "010", "000"),
    ".": ("000", "000", "000", "000", "010"),
    " ": ("000", "000", "000", "000", "000"),
}


def draw_text(canvas, x, y, label, color, scale=1):
    for i, character in enumerate(label):
        for dy, row in enumerate(GLYPHS[character]):
            for dx, bit in enumerate(row):
                if bit == "1":
                    canvas.rect(x + (i * 4 + dx) * scale, y + dy * scale, scale, scale, color)


def project(u, v, z=0):
    return 125 + u - v, 54 + round(0.30 * u + 0.44 * v) - z


def ground(canvas, u, v, w, d, color, z=0):
    canvas.polygon([project(x, y, z) for x, y in ((u, v), (u + w, v), (u + w, v + d), (u, v + d))], color)


def box(canvas, u, v, w, d, bottom, top, colors):
    a, b, c, e = [project(x, y, top) for x, y in ((u, v), (u + w, v), (u + w, v + d), (u, v + d))]
    depth = top - bottom
    down = [(x, y + depth) for x, y in (a, b, c, e)]
    canvas.polygon([e, c, down[2], down[3]], colors[1])
    canvas.polygon([b, c, down[2], down[1]], colors[2])
    canvas.polygon([a, b, c, e], colors[0])


def wall_position(wall, distance, z=0):
    return project(distance, 0, z) if wall == "back" else project(0, distance, z)


def wall_rect(canvas, wall, start, end, bottom, top, color):
    canvas.polygon([
        wall_position(wall, start, bottom), wall_position(wall, end, bottom),
        wall_position(wall, end, top), wall_position(wall, start, top),
    ], color)


def draw_floor(canvas, pattern):
    box(canvas, 0, 0, SHOP_WIDTH, SHOP_DEPTH, -6, -2, ("edge", "edge", "ink"))
    box(canvas, 0, 0, SHOP_WIDTH, SHOP_DEPTH, -2, 0, ("floor", "wooddark", "edge"))
    if pattern == "checker":
        for v in range(1, SHOP_DEPTH, 10):
            for u in range(1, SHOP_WIDTH, 10):
                if ((u - 1) // 10 + (v - 1) // 10) % 2:
                    ground(canvas, u, v, min(9, SHOP_WIDTH - u - 1), min(9, SHOP_DEPTH - v - 1), "tile")
    elif pattern == "terrazzo":
        for u in range(0, SHOP_WIDTH, 15):
            canvas.line(project(u, 1), project(u, SHOP_DEPTH - 1), "grout")
        for v in range(0, SHOP_DEPTH, 14):
            canvas.line(project(1, v), project(SHOP_WIDTH - 1, v), "grout")
        for i in range(156):
            x, y = project(3 + (i * 37) % 154, 3 + (i * 53) % 98)
            canvas.rect(x, y, 1 + (i % 7 == 0), 1, ("fleck", "grout", "tile")[i % 3])
    else:
        for i, v in enumerate(range(1, SHOP_DEPTH, 6)):
            if i % 2 == 0:
                ground(canvas, 1, v, SHOP_WIDTH - 2, min(6, SHOP_DEPTH - v - 1), "tile")
            canvas.line(project(1, v), project(SHOP_WIDTH - 1, v), "grout")
            for u in range(8 + i * 19 % 28, SHOP_WIDTH - 6, 32):
                end = min(v + 5, SHOP_DEPTH - 1)
                canvas.line(project(u, v), project(u, end), "grout")
                canvas.line(project(u + 3, end - 2), project(u + 9, end - 2), "floor")
    for a, b in [((0, SHOP_DEPTH), (SHOP_WIDTH, SHOP_DEPTH)), ((SHOP_WIDTH, 0), (SHOP_WIDTH, SHOP_DEPTH))]:
        canvas.line(project(*a), project(*b), "trim")
        canvas.line(project(*a, -6), project(*b, -6), "ink")


def draw_walls(canvas):
    for wall, length, face, panel in (
        ("left", SHOP_DEPTH, "sidewall", "panelside"),
        ("back", SHOP_WIDTH, "wall", "panel"),
    ):
        wall_rect(canvas, wall, 0, length, 0, WALL_HEIGHT, face)
        wall_rect(canvas, wall, 0, length, 0, 10, panel)
        wall_rect(canvas, wall, 0, length, 0, 2, "edge")
        wall_rect(canvas, wall, 0, length, 10, 11, "wooddark")
        wall_rect(canvas, wall, 0, length, 11, 12, "trim")
        wall_rect(canvas, wall, 0, length, 36, 37, "trim")
        for position in range(7, length, 9):
            canvas.line(wall_position(wall, position, 3), wall_position(wall, position, 9), "wooddark")
    corner_x, corner_y = project(0, 0, WALL_HEIGHT)
    canvas.rect(corner_x, corner_y + 2, 1, WALL_HEIGHT - 2, "wooddark")
    for wall, end in (("left", SHOP_DEPTH), ("back", SHOP_WIDTH)):
        x, y = wall_position(wall, end, WALL_HEIGHT)
        canvas.rect(x, y, 2, WALL_HEIGHT + 1, "edge")
        canvas.dot(x, y, "trim")


def draw_window(canvas, wall, center):
    for radius, bottom, top, color in (
        (13, 13, 33, "wooddark"), (12, 14, 33, "trim"),
        (10, 16, 31, "blue"), (9, 23, 30, "glass"),
    ):
        wall_rect(canvas, wall, center - radius, center + radius, bottom, top, color)
    for offset, high in ((-8, 25), (-5, 23), (3, 25), (6, 27)):
        wall_rect(canvas, wall, center + offset, center + offset + 2, 16, high, "teal")
        canvas.dot(*wall_position(wall, center + offset + 1, high - 2), "gold")
    wall_rect(canvas, wall, center - 10, center + 10, 23, 24, "trim")
    wall_rect(canvas, wall, center - 1, center + 1, 16, 31, "trim")
    wall_rect(canvas, wall, center - 14, center + 14, 13, 14, "cream")


def draw_door(canvas, wall, center, opening=0, pole_phase=0):
    for radius, bottom, top, color in (
        (11, 0, 33, "edge"), (10, 0, 33, "trim"), (8, 0, 31, "teal"),
        (7, 2, 8, "wooddark"), (6, 11, 28, "ink"), (5, 12, 27, "glass"),
        (5, 13, 17, "blue"),
    ):
        wall_rect(canvas, wall, center - radius, center + radius, bottom, top, color)
    canvas.line(wall_position(wall, center - 4, 17), wall_position(wall, center + 4, 26), "glint")
    wall_rect(canvas, wall, center - 5, center + 5, 19, 20, "teal")
    canvas.dot(*wall_position(wall, center + 6, 9), "gold")
    if opening:
        wall_rect(canvas, wall, center - 7, center + 7, 0, 31, "ink")
        wall_rect(canvas, wall, center - 7, center + 7, 0, 2, "gold")
        leaf_edge = center + 7 - min(12, opening * 4)
        wall_rect(canvas, wall, center - 7, leaf_edge, 2, 30, "teal")
        wall_rect(canvas, wall, center - 6, leaf_edge, 13, 27, "glass")
        canvas.dot(*wall_position(wall, leaf_edge, 9), "gold")
    if wall == "back":
        ground(canvas, center - 9, 4, 18, 8, "edge")
        ground(canvas, center - 7, 5, 14, 5, "wooddark")
    else:
        ground(canvas, 4, center - 9, 8, 18, "edge")
        ground(canvas, 5, center - 7, 5, 14, "wooddark")
    x, y = wall_position(wall, center - 13, 24)
    canvas.rect(x - 2, y - 6, 5, 15, "ink")
    for row in range(11):
        for column in range(3):
            color = ("red", "red", "cream", "cream", "blue", "blue")[(row - column + pole_phase) % 6]
            canvas.dot(x - 1 + column, y - 4 + row, color)
    for height in (-6, 7):
        canvas.rect(x - 2, y + height, 5, 2, "gold")
        canvas.dot(x, y + height, "cream")


def draw_sign(canvas, wall, start, label):
    width = 4 * len(label) + 3
    wall_rect(canvas, wall, start, start + width, 19, 31, "wooddark")
    wall_rect(canvas, wall, start + 1, start + width - 1, 21, 30, "gold")
    wall_rect(canvas, wall, start + 2, start + width - 2, 22, 29, "edge")
    for i, letter in enumerate(label):
        for dy, row in enumerate(GLYPHS[letter]):
            for dx, bit in enumerate(row):
                if bit == "1":
                    canvas.dot(*wall_position(wall, start + 2 + i * 4 + dx, 28 - dy), "cream")


def draw_poster(canvas, wall, center):
    wall_rect(canvas, wall, center - 5, center + 5, 17, 30, "wooddark")
    wall_rect(canvas, wall, center - 4, center + 4, 18, 29, "cream")
    wall_rect(canvas, wall, center - 2, center + 2, 22, 26, "skin")
    wall_rect(canvas, wall, center - 2, center + 1, 25, 27, "ink")
    wall_rect(canvas, wall, center - 3, center + 3, 19, 20, "red")


def draw_clock(canvas, wall, center):
    x, y = wall_position(wall, center, 26)
    canvas.sprite(x - 4, y - 4, (
        "..KKKK...",
        ".KCCCCK..",
        "KCCCCCCK.",
        "KCCCKCCK.",
        "KCKKKCCK.",
        "KCCCCCCK.",
        ".KCCCCK..",
        "..KKKK...",
    ), {"K": "wooddark", "C": "cream"})


def draw_shelf(canvas, wall, center):
    for height in (18, 27):
        wall_rect(canvas, wall, center - 9, center + 9, height - 1, height, "wooddark")
        wall_rect(canvas, wall, center - 9, center + 9, height, height + 1, "trim")
        for offset, color, size in ((-6, "teal", 5), (-2, "red", 4), (3, "gold", 6), (6, "cream", 3)):
            wall_rect(canvas, wall, center + offset - 1, center + offset + 1, height + 1, height + size, color)
            canvas.dot(*wall_position(wall, center + offset, height + size + 1), "cream")


def draw_station(canvas, wall, center):
    for radius, bottom, top, color in (
        (13, 14, 34, "wooddark"), (12, 15, 34, "gold"), (10, 16, 32, "edge"),
        (9, 17, 31, "glass"), (8, 17, 21, "teal"),
    ):
        wall_rect(canvas, wall, center - radius, center + radius, bottom, top, color)
    for offset in (-5, -2):
        canvas.line(wall_position(wall, center + offset, 21), wall_position(wall, center + offset + 8, 30), "glint")
    for offset in (-12, 12):
        canvas.dot(*wall_position(wall, center + offset, 33), "cream")
    if wall == "back":
        u, v, w, d = center - 14, 1, 28, 8
    else:
        u, v, w, d = 1, center - 14, 8, 28
    box(canvas, u + 1, v + 1, w - 2, d - 2, 0, 11, ("wood", "wooddark", "edge"))
    box(canvas, u, v, w, d, 10, 13, ("wood", "gold", "wooddark"))
    for offset, color in ((-9, "teal"), (-6, "cream"), (7, "red"), (9, "gold")):
        x, y = project(center + offset, 4, 13) if wall == "back" else project(4, center + offset, 13)
        canvas.rect(x, y - 3, 2, 4, color)
        canvas.dot(x, y - 4, "cream")
    x, y = project(center + 3, 5, 13) if wall == "back" else project(5, center + 1, 13)
    canvas.line((x - 3, y), (x + 1, y + 1), "ink")
    canvas.dot(x - 2, y, "white")
    canvas.dot(x + 1, y + 1, "cream")


# Each portrait has a separate silhouette and pose. Coordinates stay on the
# native pixel grid so these poses can be swapped without resampling.
BARBER = (
    "...HHHH....",
    "..HHHHHH...",
    "..HSSSSH...",
    "..HSSKSS...",
    "...SSSS....",
    "....DD.....",
    "..HWWWH....",
    ".HWWTWWHS..",
    ".HWWTWWSS.I",
    ".HSWTWH..I.",
    "..HWTWH....",
    "...TTTH....",
    "...HLHH....",
    "...HL.H....",
    "...H..H....",
    "..HH..HH...",
)
CLIENT = (
    "...HHHH....",
    "..HHHHHH...",
    "..HSSSSH...",
    "..HSSKSS...",
    "...DSSS....",
    "....DD.....",
    "..HTTTH....",
    ".HTWTTHH...",
    ".HTWTTTH...",
    ".HSTTTSH...",
    "..HTTTH....",
    "...LKL.....",
    "...LK.L....",
    "...L..L....",
    "..HH..HH...",
)
WALK_POSES = (
    CLIENT[:11] + ("...LKL.....", "..L..LL....", "..L...L....", ".HH...HH..."),
    CLIENT[:11] + ("...LKL.....", "....LL.....", "....L......", "...HH......"),
    CLIENT[:11] + ("...LKL.....", "...LL.L....", "...L...L...", "..HH...HH.."),
    CLIENT[:11] + ("...LKL.....", "....LL.....", ".....L.....", ".....HH...."),
)
PAYING = CLIENT[:7] + (".HTWTTHH...", ".HTWTTTTHS.", ".HSTTTHHSG.") + CLIENT[10:]
SEATED = (
    "...HHHH....",
    "..HHHHHH...",
    "..HSSSSH...",
    "..HSSSKS...",
    "...DSSS....",
    "....DD.....",
    ".HTTTTTH...",
    ".HWTTTTTH..",
    ".HWTTTSHH..",
    "..LLKL.....",
    "...L.KL....",
    "...HH.HH...",
)
CAPE = (
    "....HHHH....",
    "...HHHHHH...",
    "...HSSSSH...",
    "...HSSSKS...",
    "....DSSS....",
    "...HTSSTH...",
    "..TWWWWTTH..",
    "..TWWWTWTTH.",
    ".TWWTWWWTTH.",
    ".TWTWWTWTTH.",
    "..TTTTTTTH..",
    "....L..L....",
    "....HH.HH...",
)
CHAIR = (
    "...KKKKKKK.....",
    "..KRRRRRRRK....",
    "..KRLLLLLRK....",
    "..KRLLLLLRK....",
    "..KRRRRRRRK....",
    "..KRRRRRRRK....",
    "..KKRRRRRKK....",
    "..IKKKKKKKRI...",
    ".KIRRRRRLRRKK..",
    ".KKRRRRLRRRRK..",
    "..KKRRRRRRKK...",
    "....KKKKKK.I...",
    ".....ICI...I...",
    ".....ICI..KKK..",
    "....KIIIK.KK...",
    "...KIICIIK.....",
    "...KKKKKKK.....",
)
PLANT = (
    "....G.......",
    "..GGG..g....",
    "...gGGgggg..",
    ".gg.gGggG...",
    "gggG.gGG.G..",
    "..GGggG.GGG.",
    "....ggGGGG..",
    "..GGGgG.....",
    ".GGG.GGGG...",
    ".....G.GGG..",
    "..KRRRRK....",
    "..KLRRRK....",
    "...KRRK.....",
    "...KRRK.....",
    "...KKKK.....",
)
REGISTER = (
    "...KKKKK...",
    "..KWWWWWK..",
    "..KWGGGWK..",
    "..KKKKKKK..",
    ".KKWWWWWKK.",
    "KWWKWWKWWWK",
    "KCCCCCCCCCK",
    ".KKKKKKKKK.",
)


def draw_character(canvas, u, v, pose, outfit, skin="skin", hair="ink", flip=False, lift=0, coverage=4):
    x, y = project(u, v)
    if coverage >= 3 and pose not in (SEATED, CAPE):
        canvas.rect(x - 5, y - 1, 10, 2, "grout")
        canvas.rect(x - 3, y, 7, 1, "shadow")
    shade = "deep" if skin == "skinshade" else "skinshade"
    canvas.sprite(x - len(pose[0]) // 2, y - len(pose) - lift, pose, {
        "H": hair, "K": "ink", "S": skin, "D": shade, "W": "white",
        "T": outfit, "L": "edge", "I": "glint", "G": "gold",
    }, flip, coverage)


def draw_chair(canvas, u, v, color, flip, client=("skin", "wooddark")):
    x, y = project(u, v)
    canvas.rect(x - 7, y - 3, 15, 3, "grout")
    canvas.sprite(x - 7, y - 17, CHAIR, {
        "K": "ink", "R": color, "L": "lightred" if color == "red" else "glass",
        "I": "shadow", "C": "glint",
    }, flip)
    if client:
        skin, hair = client
        draw_character(canvas, u, v, CAPE, "white", skin, hair, flip=flip, lift=6)


def draw_plant(canvas, u, v):
    x, y = project(u, v)
    canvas.rect(x - 5, y - 2, 10, 2, "shadow")
    canvas.sprite(x - 6, y - 15, PLANT, {
        "G": "green", "g": "leaf", "R": "red", "L": "lightred", "K": "edge",
    })


def draw_bench(canvas, u, v, wall, seat, occupied=True):
    w, d = (29, 10) if wall == "back" else (10, 29)
    ground(canvas, u - 1, v, w + 3, d + 2, "grout")
    for x, y in ((u + 1, v + d - 2), (u + w - 3, v + d - 2), (u + w - 3, v + 1)):
        box(canvas, x, y, 2, 2, 0, 7, ("wood", "wooddark", "ink"))
    box(canvas, u, v, w if wall == "back" else 3, d if wall == "left" else 3, 7, 15,
        ("gold", "wooddark", "edge"))
    for offset in (1, 10, 19):
        x, y = (u + offset, v + 2) if wall == "back" else (u + 2, v + offset)
        box(canvas, x, y, 8, 8, 4, 7, (seat, "wooddark", "edge"))
    x, y = (u + 14, v + 8) if wall == "back" else (u + 8, v + 14)
    if occupied:
        draw_character(canvas, x, y, SEATED, "violet", "skinshade", lift=4)
    x, y = project(u + w - 4, v + d - 5, 7)
    canvas.line((x - 3, y), (x + 1, y + 1), "cream")


def draw_desk(canvas, u, v, sale=False):
    box(canvas, u - 13, v - 5, 29, 13, 0, 10, ("wooddark", "panel", "wooddark"))
    box(canvas, u - 13, v - 5, 29, 13, 10, 13, ("wood", "gold", "wooddark"))
    for offset in (-11, -2, 7):
        a = project(u + offset, v + 8, 7)
        b = project(u + offset + 7, v + 8, 7)
        canvas.polygon([a, b, (b[0], b[1] + 4), (a[0], a[1] + 4)], "panelside")
        canvas.line(a, b, "wooddark")
    x, y = project(u - 6, v - 1, 13)
    canvas.sprite(x - 5, y - 7, REGISTER, {
        "K": "ink", "W": "cream", "G": "cream" if sale else "leaf", "C": "glass",
    })
    if sale:
        canvas.rect(x - 3, y, 7, 2, "gold")
        canvas.rect(x - 2, y, 5, 1, "ink")
    x, y = project(u + 8, v + 2, 13)
    canvas.rect(x - 3, y - 1, 6, 3, "edge")
    canvas.rect(x - 2, y - 1, 5, 2, "cream")
    canvas.dot(x + 2, y - 1, "red")


def draw_payment(canvas, u, v, amount=25, age=0):
    x, y = project(u, v, 23 + age // 2)
    label = f"+€{amount}"
    draw_text(canvas, x - 16, y + 1, label, "edge")
    draw_text(canvas, x - 17, y, label, "gold" if age > 15 else "cream")


def draw_preview(theme):
    canvas = Canvas(COLORS | theme["colors"])
    draw_floor(canvas, theme["pattern"])
    draw_walls(canvas)
    draw_window(canvas, *theme["window"])
    draw_shelf(canvas, *theme["shelf"])
    draw_poster(canvas, *theme["poster"])
    draw_sign(canvas, *theme["sign"], theme["name"])
    draw_clock(canvas, *theme["clock"])
    draw_door(canvas, *theme["door"])

    objects = []

    def queue(u, v, draw, *args):
        objects.append((project(u, v)[1], draw, args))

    for i, (wall, center) in enumerate(theme["stations"]):
        draw_station(canvas, wall, center)
        left = wall == "left"
        u, v = (24, center) if left else (center, 24)
        queue(u, v, draw_chair, u, v, theme["chair"], left)
        barber_u, barber_v = (u + 4, v + 12) if left else (u + 10, v - 2)
        queue(barber_u, barber_v, draw_character, barber_u, barber_v,
              BARBER, "teal" if i == 0 else "red", "skin" if i == 0 else "skinshade",
              "ink", not left)

    u, v, wall = theme["bench"]
    front_u, front_v = (u + 29, v + 10) if wall == "back" else (u + 10, v + 29)
    queue(front_u, front_v, draw_bench, u, v, wall, theme["chair"])
    u, v = theme["desk"]
    queue(u + 16, v + 8, draw_desk, u, v)
    u, v = theme["pay"]
    queue(u, v, draw_character, u, v, CLIENT, "teal", "skin", "ink", True)
    u, v = theme["arrival"]
    queue(u, v, draw_character, u, v, CLIENT, "blue", "skin", "wooddark", theme["door"][0] == "back")
    u, v = theme["plant"]
    queue(u, v, draw_plant, u, v)

    for _, draw, args in sorted(objects, key=lambda item: item[0]):
        draw(canvas, *args)
    draw_payment(canvas, *theme["pay"])

    return canvas


@dataclass(frozen=True)
class Visit:
    start: int
    seat: tuple[int, int]
    chair: tuple[int, int]
    outfit: str
    skin: str
    hair: str
    price: int
    call: int
    sit: int
    finish: int
    to_chair: tuple[tuple[int, int], ...]
    to_desk: tuple[tuple[int, int], ...]


VISITS = (
    Visit(22, (23, 58), (49, 24), "teal", "skin", "wooddark", 25, 68, 107, 172,
          ((33, 59), (40, 48), (49, 34)), ((49, 38), (67, 55), (103, 70), (119, 80))),
    Visit(89, (23, 68), (111, 24), "violet", "skinshade", "ink", 35, 56, 95, 169,
          ((40, 67), (75, 58), (104, 49), (111, 35)), ((111, 48), (114, 66), (119, 78))),
)
OUTSIDE = (-13, 82)
THRESHOLD = (17, 82)
COUNTER = (127, 83)
AT_DESK = 201
LEAVE_DESK = 216
EXIT = 268


def walk(points, frame, start, end):
    # Move at a constant projected speed across the route, including turns.
    segments = list(zip(points, points[1:]))
    lengths = [math.dist(project(*a), project(*b)) for a, b in segments]
    distance = (frame - start) / (end - start) * sum(lengths)
    for (a, b), length in zip(segments, lengths):
        if distance <= length:
            fraction = distance / length
            u, v = (round(begin + (finish - begin) * fraction) for begin, finish in zip(a, b))
            return u, v, b[0] - b[1] < a[0] - a[1]
        distance -= length
    raise ValueError(f"Walking frame {frame} is outside the route")


def guest_pose(visit, age):
    if age < 22:
        route, start, end = (OUTSIDE, THRESHOLD), 0, 22
    elif age < 43:
        route, start, end = (THRESHOLD, (30, 78), (30, visit.seat[1]), visit.seat), 22, 43
    elif age < visit.call:
        return *visit.seat, False, SEATED, 4, 4
    elif age < visit.sit:
        route, start, end = (visit.seat, *visit.to_chair, visit.chair), visit.call, visit.sit
    elif age < visit.finish:
        return None
    elif age < AT_DESK:
        route, start, end = (visit.chair, *visit.to_desk, COUNTER), visit.finish, AT_DESK
    elif age < LEAVE_DESK:
        return *COUNTER, False, PAYING, 0, 4
    else:
        route = (COUNTER, (103, 91), (62, 92), (30, 88), THRESHOLD, OUTSIDE)
        start, end = LEAVE_DESK, EXIT
    u, v, flip = walk(route, age, start, end)
    step = (age - start) // 3 % len(WALK_POSES)
    return u, v, flip, WALK_POSES[step], 1 if step % 2 else 0, min(4, age + 1, EXIT - age)


def draw_barber(canvas, u, v, index, frame, cutting):
    period = (11, 20)[index]
    beat = (frame + index * 6) % period
    if cutting and beat < period - 3:
        pose = BARBER
    else:
        pose = BARBER[:7] + (".HWWTWWH...", ".HWWTWWH...", ".HSWTWSH...") + BARBER[10:]
    outfit, skin = (("teal", "skin"), ("red", "skinshade"))[index]
    draw_character(canvas, u, v, pose, outfit, skin, flip=True, lift=int(cutting and beat < 3))
    if cutting and beat in (3, 4, 5):
        x, y = project(u, v)
        canvas.dot(x - 7, y - 11, "cream")
        if beat == 4:
            canvas.dot(x - 9, y - 9, "glint")


def draw_rosewood_base():
    theme = THEMES["rosewood"]
    canvas = Canvas(COLORS)
    box(canvas, -14, 75, 14, 14, -5, -2, ("wooddark", "edge", "ink"))
    box(canvas, -7, 75, 7, 14, -2, 0, ("tile", "wooddark", "edge"))
    draw_floor(canvas, theme["pattern"])
    draw_walls(canvas)
    draw_window(canvas, *theme["window"])
    draw_shelf(canvas, *theme["shelf"])
    draw_poster(canvas, *theme["poster"])
    draw_sign(canvas, *theme["sign"], theme["name"])
    draw_clock(canvas, *theme["clock"])
    for station in theme["stations"]:
        draw_station(canvas, *station)
    draw_text(canvas, 169, 10, "COREBASE", "cream", scale=2)
    draw_text(canvas, 169, 24, "BIG TECH FOR LITTLE SHOPS. FOR FREE", "gold")
    return canvas


def animation_frame(base, frame):
    frame %= LOOP_FRAMES
    theme = THEMES["rosewood"]
    canvas = Canvas(COLORS)
    canvas.rows = [row.copy() for row in base.rows]
    objects = []
    payments = []
    opening = 0

    def queue(sort_y, draw, *args):
        objects.append((sort_y, draw, args))

    for index, visit in enumerate(VISITS):
        age = (frame - visit.start) % LOOP_FRAMES
        cutting = visit.sit <= age < visit.finish
        u, v = visit.chair
        guest = (visit.skin, visit.hair) if cutting else None
        queue(project(u, v)[1], draw_chair, u, v, theme["chair"], False, guest)
        queue(project(u + 10, v - 2)[1], draw_barber, u + 10, v - 2, index, frame, cutting)

        # A departing guest can still be on screen when the next visit starts.
        for elapsed in (age, age + LOOP_FRAMES):
            if elapsed >= EXIT:
                continue
            if AT_DESK + 3 <= elapsed < AT_DESK + 27:
                payments.append((visit.price, elapsed - AT_DESK - 3))
            pose = guest_pose(visit, elapsed)
            if pose is None:
                continue
            u, v, flip, sprite, lift, coverage = pose
            if abs(v - theme["door"][1]) <= 5:
                opening = max(opening, min(3, (19 - abs(u)) // 4))
            sort_y = project(u, v)[1] + (6 if sprite is SEATED else 0)
            queue(sort_y, draw_character, u, v, sprite, visit.outfit, visit.skin, visit.hair,
                  flip, lift, coverage)

    draw_door(canvas, *theme["door"], opening, frame * 72 // LOOP_FRAMES)
    u, v, wall = theme["bench"]
    queue(project(u + 7, v + 16)[1], draw_bench, u, v, wall, theme["chair"], False)
    u, v = theme["desk"]
    queue(project(u + 7, v + 8)[1], draw_desk, u, v, any(age < 9 for _, age in payments))
    u, v = theme["plant"]
    queue(project(u, v)[1], draw_plant, u, v)
    for _, draw, args in sorted(objects, key=lambda item: item[0]):
        draw(canvas, *args)
    for price, age in payments:
        draw_payment(canvas, *COUNTER, price, age)
    return canvas


def render_animation(output):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise SystemExit("Install FFmpeg to export the GIF (the preview PNGs only need Python).")
    base = draw_rosewood_base()
    with tempfile.TemporaryDirectory(prefix="corebase-barbershop-") as directory:
        frames = Path(directory)
        for frame in range(LOOP_FRAMES):
            animation_frame(base, frame).png(frames / f"{frame:03}.png")
        subprocess.run(
            [ffmpeg, "-v", "error", "-y", "-framerate", str(FPS), "-i", str(frames / "%03d.png"),
             "-filter_complex", "split[draw][colors];[colors]palettegen[palette];"
             "[draw][palette]paletteuse=dither=none:diff_mode=rectangle",
             "-loop", "0", str(output)],
            check=True,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--theme", choices=THEMES)
    mode.add_argument("--animate", action="store_true", help="Export the Rosewood GIF with FFmpeg")
    args = parser.parse_args()
    if args.animate:
        output = HERE / "barbershop.gif"
        render_animation(output)
        print(output)
        return
    for name in (args.theme,) if args.theme else THEMES:
        output = HERE / f"{name}.png"
        draw_preview(THEMES[name]).png(output)
        print(output)


if __name__ == "__main__":
    main()
