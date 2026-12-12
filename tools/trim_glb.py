"""Trim a KayKit character GLB: keep only the animation clips the game uses and
garbage-collect every accessor/bufferView that is no longer referenced.

Pure stdlib (struct/json), deterministic: same input -> byte-identical output.

Usage: python tools/trim_glb.py <in.glb> <out.glb> ClipA ClipB ...
"""
import json, os, struct, sys

KEEP_DEFAULT = ["Idle", "Walking_A", "Running_A", "Spellcasting", "Sit_Floor_Idle",
                "Interact", "Hit_A", "Death_A", "Cheer", "Lie_Down", "Use_Item"]

ADDR_KEYS = ("accessor", "indices", "input", "output", "inverseBindMatrices")


def read_glb(path):
    with open(path, "rb") as f:
        magic, ver, length = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67, "not a glb"
        jlen, jtype = struct.unpack("<II", f.read(8))
        js = json.loads(f.read(jlen).decode("utf-8"))
        blen, btype = struct.unpack("<II", f.read(8))
        return js, f.read(blen)


def write_glb(path, js, bin_chunk):
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    bb = bin_chunk + b"\x00" * ((4 - len(bin_chunk) % 4) % 4)
    total = 12 + 8 + len(jb) + (8 + len(bb) if bb else 0)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A))
        f.write(jb)
        if bb:
            f.write(struct.pack("<II", len(bb), 0x004E4942))
            f.write(bb)


def collect_accessors(js):
    """Every accessor index referenced by mesh attributes, indices, skins,
    morph targets or (kept) animations."""
    used = set()

    def walk(obj):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k == "attributes" and isinstance(v, dict):
                    for val in v.values():
                        if isinstance(val, int):
                            used.add(val)
                elif k in ADDR_KEYS and isinstance(v, int):
                    used.add(v)
                elif k in ("accessors", "targets") and isinstance(v, list):
                    for val in v:
                        if isinstance(val, int):
                            used.add(val)
                elif k == "targets" and isinstance(v, dict):
                    walk(v)
                else:
                    walk(v)
        elif isinstance(obj, list):
            for v in obj:
                walk(v)

    walk(js)
    return used


def trim(src, dst, keep):
    js, bin_chunk = read_glb(src)
    before = os.path.getsize(src)
    anims = js.get("animations", [])
    kept = [a for a in anims if a.get("name") in keep]
    js["animations"] = kept

    used = collect_accessors(js)

    # Views needed by kept accessors (including sparse) and by embedded images.
    views = js.get("bufferViews", [])
    needed_views = set()
    for ai in used:
        acc = js["accessors"][ai]
        if acc.get("bufferView") is not None:
            needed_views.add(acc["bufferView"])
        sparse = acc.get("sparse", {})
        for part in ("indices", "values"):
            sbv = sparse.get(part, {}).get("bufferView")
            if sbv is not None:
                needed_views.add(sbv)
    for img in js.get("images", []):
        if img.get("bufferView") is not None:
            needed_views.add(img["bufferView"])

    # Rebuild the single binary buffer from the needed views.
    new_bin = bytearray()
    view_remap = {}
    new_views = []
    for old_i in sorted(needed_views):
        bv = dict(views[old_i])
        start = bv.get("byteOffset", 0)
        data = bin_chunk[start:start + bv["byteLength"]]
        pad = (4 - len(new_bin) % 4) % 4
        new_bin.extend(b"\x00" * pad)
        bv["byteOffset"] = len(new_bin)
        new_bin.extend(data)
        view_remap[old_i] = len(new_views)
        new_views.append(bv)

    # Keep only used accessors and remap their view indices.
    acc_remap = {}
    new_accessors = []
    for old_i in sorted(used):
        acc = dict(js["accessors"][old_i])
        if acc.get("bufferView") is not None:
            acc["bufferView"] = view_remap[acc["bufferView"]]
        sparse = acc.get("sparse")
        if sparse:
            for part in ("indices", "values"):
                if part in sparse and sparse[part].get("bufferView") is not None:
                    sparse[part]["bufferView"] = view_remap[sparse[part]["bufferView"]]
        acc_remap[old_i] = len(new_accessors)
        new_accessors.append(acc)

    # Remap accessor references everywhere (attributes, indices, animations...).
    def fix(obj):
        if isinstance(obj, dict):
            for k, v in list(obj.items()):
                if k == "attributes" and isinstance(v, dict):
                    for sem in list(v.keys()):
                        if isinstance(v[sem], int):
                            v[sem] = acc_remap[v[sem]]
                elif k in ADDR_KEYS and isinstance(v, int):
                    obj[k] = acc_remap[v]
                elif k in ("accessors", "targets") and isinstance(v, list):
                    obj[k] = [acc_remap[x] if isinstance(x, int) else x for x in v]
                else:
                    fix(v)
        elif isinstance(obj, list):
            for v in obj:
                fix(v)

    fix(js)
    for img in js.get("images", []):
        if img.get("bufferView") is not None:
            img["bufferView"] = view_remap[img["bufferView"]]
    js["accessors"] = new_accessors
    js["bufferViews"] = new_views
    js["buffers"] = [{"byteLength": len(new_bin)}]

    write_glb(dst, js, bytes(new_bin))
    after = os.path.getsize(dst)
    print(f"{os.path.basename(dst)}: {before//1024} KB -> {after//1024} KB  "
          f"anims {len(anims)} -> {len(kept)}  accessors {len(js['accessors'])}  views {len(new_views)}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    keep = set(sys.argv[3:]) if len(sys.argv) > 3 else set(KEEP_DEFAULT)
    trim(sys.argv[1], sys.argv[2], keep)
