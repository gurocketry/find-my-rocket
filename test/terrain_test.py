import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from struct import pack
from scripts.terrain import height, touchdown, adjust


class TerrainTest(unittest.TestCase):
    rows = [[0,0,0,100,-10],[5,50,0,50,-10],[10,100,0,0,-10]]

    def test_hill(self):
        self.assertEqual(touchdown(self.rows, lambda x,y: 25)[-1][:4], [7.5,75,0,25])

    def test_valley(self):
        self.assertEqual(touchdown(self.rows, lambda x,y: -25)[-1][:4], [12.5,125,0,-25])
        self.assertIsNone(touchdown(self.rows, lambda x,y: -310))

    def test_local_tile(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            profile = {"lat":55.5, "lon":-4.5}
            self.assertIsNone(adjust(self.rows,profile,folder))
            tile = folder / "N55W005.hgt"
            tile.write_bytes(b"".join(pack(">h",x) for x in range(1201))*1201)
            self.assertAlmostEqual(height(folder,55.5,-4.5),600)
            self.assertLess(adjust(self.rows,profile,folder)[-1][0],10)
