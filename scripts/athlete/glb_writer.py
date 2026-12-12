"""Small glTF 2 writer for the articulated HM08 athlete and grouped hard goods."""
from collections import defaultdict
from io import BytesIO
import json
import struct
import numpy as np


class Glb:
    def __init__(self):
        self.binary = bytearray()
        self.doc = {"asset": {"version": "2.0", "generator": "Alpine Ski Pro / HM08 race athlete"},
                    "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [],
                    "bufferViews": [], "accessors": [], "materials": [], "skins": []}

    def node(self, name, parent=None, **fields):
        index = len(self.doc["nodes"])
        node = {"name": name, **fields}
        if parent is None:
            self.doc["scenes"][0]["nodes"].append(index)
        else:
            self.doc["nodes"][parent].setdefault("children", []).append(index)
        self.doc["nodes"].append(node)
        return index

    def view(self, data):
        self.binary.extend(bytes(-len(self.binary) % 4))
        index = len(self.doc["bufferViews"])
        self.doc["bufferViews"].append({"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(data)})
        self.binary.extend(data)
        return index

    def array(self, values, kind, component=5126, bounds=False):
        dtype = {5123: "<u2", 5125: "<u4", 5126: "<f4"}[component]
        values = np.asarray(values, dtype=dtype)
        item = {"type": kind, "componentType": component, "count": len(values),
                "bufferView": self.view(values.tobytes())}
        if bounds:
            item.update(min=values.min(axis=0).tolist(), max=values.max(axis=0).tolist())
        index = len(self.doc["accessors"])
        self.doc["accessors"].append(item)
        return index

    def texture(self, image, name, fmt="JPEG"):
        buffer = BytesIO()
        image.save(buffer, fmt, **({"quality": 91} if fmt == "JPEG" else {}))
        images = self.doc.setdefault("images", [])
        textures = self.doc.setdefault("textures", [])
        textures.append({"source": len(images)})
        images.append({"name": name, "bufferView": self.view(buffer.getvalue()), "mimeType": "image/"+fmt.lower()})
        return len(textures)-1

    def material(self, name, rgb, roughness, metallic=0, texture=None, normal=None):
        pbr = {"baseColorFactor": [*rgb, 1], "roughnessFactor": roughness, "metallicFactor": metallic}
        if texture is not None:
            pbr["baseColorTexture"] = {"index": texture}
        m = {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": True}
        if normal is not None:
            m["normalTexture"] = {"index": normal, "scale": .34}
        self.doc["materials"].append(m)
        return len(self.doc["materials"])-1

    def attach(self, node, primitives, name):
        self.doc["nodes"][node]["mesh"] = len(self.doc["meshes"])
        self.doc["meshes"].append({"name": name, "primitives": primitives})

    def write(self, path):
        self.binary.extend(bytes(-len(self.binary) % 4))
        self.doc["buffers"] = [{"byteLength": len(self.binary)}]
        data = json.dumps(self.doc, separators=(",", ":"), allow_nan=False).encode()
        data += b" " * (-len(data) % 4)
        path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28+len(self.binary)+len(data)) +
                         struct.pack("<I4s", len(data), b"JSON") + data +
                         struct.pack("<I4s", len(self.binary), b"BIN\x00") + self.binary)


class Surface:
    """Collect indexed strips, retaining continuous normals before GPU UV splits."""
    def __init__(self):
        self.points, self.uv, self.colors, self.tris = [], [], [], []
        self.joints, self.weights = [], []

    def vertex(self, p, uv=(0, 0), color=(1, 1, 1)):
        i = len(self.points)
        self.points.append(p)
        self.uv.append(uv)
        self.colors.append(color)
        return i

    def grid(self, rows, wrap=False):
        for lo, hi in zip(rows, rows[1:]):
            for j in range(len(lo) if wrap else len(lo)-1):
                k = (j+1) % len(lo)
                self.tris.extend(((lo[j], lo[k], hi[j]), (lo[k], hi[k], hi[j])))

    def primitive(self, g, material, normals=None):
        points, tris = np.asarray(self.points), np.asarray(self.tris)
        if normals is None:
            normal = np.cross(points[tris[:, 1]]-points[tris[:, 0]], points[tris[:, 2]]-points[tris[:, 0]])
            normals = np.zeros_like(points, dtype=float)
            for column in tris.T:
                np.add.at(normals, column, normal)
            normals /= np.maximum(1e-10, np.linalg.norm(normals, axis=1, keepdims=True))
        attrs = {"POSITION": g.array(points, "VEC3", bounds=True), "NORMAL": g.array(normals, "VEC3"),
                 "TEXCOORD_0": g.array(self.uv, "VEC2")}
        if np.any(np.asarray(self.colors) != 1):
            attrs["COLOR_0"] = g.array(self.colors, "VEC3")
        if self.joints:
            attrs.update(JOINTS_0=g.array(self.joints, "VEC4", 5123), WEIGHTS_0=g.array(self.weights, "VEC4"))
        return {"attributes": attrs, "indices": g.array(tris.ravel(), "SCALAR", 5123 if len(points)<65536 else 5125),
                "material": material}


class Hardware:
    """One draw primitive per substance per moving part, including small hardware."""
    def __init__(self, g, node):
        self.g, self.node = g, node
        self.surfaces = defaultdict(Surface)

    def rings(self, mat, sections, color=(1, 1, 1), sides=36, a0=-np.pi, a1=np.pi):
        surface = self.surfaces[mat]
        rows = []
        # Row coordinates: y, radius x, radius z, centre z, centre x.
        angles = np.linspace(a0, a1, sides+1)
        for i, (y, rx, rz, cz, cx) in enumerate(sections):
            rows.append([surface.vertex((cx+rx*np.sin(a), y, cz+rz*np.cos(a)), (j/sides, i/max(1,len(sections)-1)), color)
                         for j, a in enumerate(angles)])
        surface.grid(rows)

    def ellipsoid(self, mat, center, radii, color=(1, 1, 1), sides=24, rings=12):
        x,y,z = center
        rx,ry,rz = radii
        self.rings(mat, [(y+ry*np.sin(t), rx*max(.001,np.cos(t)),rz*max(.001,np.cos(t)),z,x)
                         for t in np.linspace(-np.pi/2,np.pi/2,rings+1)], color, sides)

    def tube(self, mat, path, radius, color=(1,1,1), sides=8):
        s = self.surfaces[mat]
        pts = np.array(path)
        rows = []
        for i, p in enumerate(pts):
            t = pts[min(len(pts)-1,i+1)]-pts[max(i-1,0)]
            t /= np.linalg.norm(t)
            v = np.cross(t, (0,0,1) if abs(t[2])<.9 else (0,1,0))
            v /= np.linalg.norm(v)
            w = np.cross(v,t)
            r = radius if isinstance(radius, (int,float)) else radius[i]
            rows.append([s.vertex(p+r*(v*np.cos(a)+w*np.sin(a)),color=color)
                         for a in np.linspace(0,2*np.pi,sides,endpoint=False)])
        s.grid(rows, True)

    def finish(self):
        self.g.attach(self.node,[s.primitive(self.g,m) for m,s in self.surfaces.items()],
                      self.g.doc["nodes"][self.node]["name"])

