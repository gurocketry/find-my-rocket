"""Local SRTM height differences relative to the launch pad."""
from functools import lru_cache
from math import cos, floor, isqrt, pi
from struct import unpack_from


@lru_cache(maxsize=4)
def tile(path):
    data = path.read_bytes()
    n = isqrt(len(data) // 2)
    if n not in (1201, 3601) or len(data) != 2*n*n:
        raise ValueError("Invalid HGT tile")
    return data, n


def height(folder, lat, lon):
    y, x = floor(lat), floor(lon)
    name = f"{'N' if y >= 0 else 'S'}{abs(y):02}{'E' if x >= 0 else 'W'}{abs(x):03}.hgt"
    data, n = tile(folder / name)
    row, col = (1-(lat-y))*(n-1), (lon-x)*(n-1)
    i, j = min(int(row), n-2), min(int(col), n-2)
    def sample(r):
        a, b = unpack_from(">hh", data, 2*(r*n+j))
        if min(a,b) == -32768:
            raise ValueError("Missing elevation")
        return a + (b-a)*(col-j)
    a, b = sample(i), sample(i+1)
    return a + (b-a)*(row-i)


def touchdown(rows, ground):
    # Intersect descending segments. Extend terminal drift for at most 30 s
    # below the launch plane, only when the final descent is stable.
    last = rows[-1]
    prev = rows[-2]
    dt = last[0]-prev[0]
    if dt <= 0:
        return None
    path = list(rows)
    if last[4] < -1 and abs(last[4]-prev[4]) < 0.1*abs(last[4]):
        for k in range(1, 31):
            path.append([last[0]+k, *(last[i]+k*(last[i]-prev[i])/dt for i in (1,2,3)), *last[4:]])
    start = max(range(len(rows)), key=lambda i: rows[i][3])
    a = path[start]
    gap = a[3]-ground(a[1],a[2])
    if gap <= 0:
        return None
    for i in range(start+1,len(path)):
        b = path[i]
        end = b[3]-ground(b[1],b[2])
        if end <= 0:
            hit = [x+(y-x)*gap/(gap-end) for x,y in zip(a,b)]
            return path[:i]+[hit]
        a, gap = b, end
    return None


def adjust(rows, profile, folder):
    lat, lon = profile["lat"], profile["lon"]
    scale = 6371000*pi/180
    try:
        pad = height(folder,lat,lon)
        def ground(x,y):
            return height(folder,lat+y/scale,lon+x/(scale*cos(lat*pi/180)))-pad
        return touchdown(rows,ground)
    except (ValueError, OSError):
        return None
