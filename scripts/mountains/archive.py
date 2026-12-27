"""Reads single tiles of a PMTiles archive (version 3) over HTTP, by ranges."""
import bisect, gzip, http.client, struct, time, urllib.request


def _numbers(data):
    out, value, shift = [], 0, 0
    for c in data:
        value |= (c & 127) << shift
        if c & 128:
            shift += 7
        else:
            out.append(value)
            value = shift = 0
    return out


def _rank(z, x, y):
    """Place of a tile along the Hilbert curve, all smaller zooms first."""
    rank, n = ((1 << (2 * z)) - 1) // 3, 1 << z
    s = n >> 1
    while s:
        rx, ry = int(bool(x & s)), int(bool(y & s))
        rank += s * s * ((3 * rx) ^ ry)
        if ry == 0:
            if rx:
                x, y = n - 1 - x, n - 1 - y
            x, y = y, x
        s >>= 1
    return rank


class Archive:
    def __init__(self, url):
        self.url = url
        head = self._get(0, 127)
        assert head[:7] == b"PMTiles" and head[7] == 3, "not a PMTiles 3 archive"
        self.root_at, self.root_size, _, _, self.leaves_at, _, self.tiles_at = struct.unpack("<7Q", head[8:64])
        self.packed = head[97] == 2
        self.known = {}
        self.root = self._directory(self.root_at, self.root_size)

    def _get(self, at, size):
        for turn in range(5):
            try:
                return urllib.request.urlopen(urllib.request.Request(self.url, headers={"Range": f"bytes={at}-{at + size - 1}"}), timeout=90).read()
            except (OSError, http.client.HTTPException) as error:
                last = error
                time.sleep(1 + turn)
        raise last

    def _directory(self, at, size):
        if (at, size) not in self.known:
            data = self._get(at, size)
            v = _numbers(gzip.decompress(data) if self.packed else data)
            n, ids, rank, places = v[0], [], 0, []
            for step in v[1:1 + n]:
                rank += step
                ids.append(rank)
            runs, sizes = v[1 + n:1 + 2 * n], v[1 + 2 * n:1 + 3 * n]
            for i, a in enumerate(v[1 + 3 * n:1 + 4 * n]):
                places.append(places[i - 1] + sizes[i - 1] if a == 0 and i else a - 1)
            self.known[at, size] = ids, runs, sizes, places
        return self.known[at, size]

    def tile(self, z, x, y):
        rank, directory = _rank(z, x, y), self.root
        while True:
            ids, runs, sizes, places = directory
            i = bisect.bisect_right(ids, rank) - 1
            if i < 0:
                return None
            if runs[i]:
                return self._get(self.tiles_at + places[i], sizes[i]) if rank < ids[i] + runs[i] else None
            directory = self._directory(self.leaves_at + places[i], sizes[i])
