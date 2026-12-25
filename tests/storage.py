# Tests the storage detection with sample output of lsblk, zpool, md and Btrfs, because
# the real computers have only single disks and one RAIDZ1 pool.
import importlib.machinery
import importlib.util
import os
import sys

sys.dont_write_bytecode = True
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "hogwatch")
loader = importlib.machinery.SourceFileLoader("hw", path)
hw = importlib.util.module_from_spec(importlib.util.spec_from_loader("hw", loader))
loader.exec_module(hw)
TB = 10**12
failed = 0


def node(name, kind, fs=None, mount=None, children=(), size=4 * TB, **more):
    return {"name": name, "kname": more.pop("kname", name), "type": kind, "size": size, "fstype": fs,
            "mountpoint": mount, "mountpoints": [mount], "model": f"Drive {name}", "rota": True,
            "tran": "sata", "children": list(children), **more}


def run(disks, zpool="", zfs="", files=None, folders=None):
    files, folders = files or {}, folders or {}
    return hw.storage_linux({"blockdevices": disks}, zpool, zfs, lambda p: files.get(p, ""),
                            lambda p: folders.get(p, []), lambda p: (3 * TB, 5 * TB))


def check(name, got, want):
    global failed
    failed += got != want
    print("PASS" if got == want else "FAIL", name, "" if got == want else f"\n  got  {got}\n  want {want}")


def short(p):
    return (p["name"], p["method"], len(p["drives"]), p["can_fail"], p["state"], p["note"])


def md(level, letters, **more):
    array = node("md0", level, "ext4", "/data", **more)
    return [node(f"sd{x}", "disk", children=[node(f"sd{x}1", "part", "linux_raid_member",
                                                  children=[array])]) for x in letters]


r = run(md("raid5", "abcd"), files={"/sys/block/md0/md/degraded": "0"})
check("RAID 5", short(r["places"][0]), ("/data", "raid5", 4, 1, "ok", ""))
check("RAID 5 raw size", r["places"][0]["raw"], 16 * TB)
r = run(md("raid6", "abcd"), files={"/sys/block/md0/md/degraded": "1", "/sys/block/md0/md/sync_action":
                                    "recover", "/sys/block/md0/md/dev-sdb1/state": "faulty"})
check("RAID 6, failed drive", short(r["places"][0]), ("/data", "raid6", 4, 2, "degraded", "Repair in progress"))
check("RAID 6, which drive", [d["id"] for d in r["places"][0]["drives"] if d["state"] != "ok"], ["sdb"])
r = run(md("raid1", "abc"), files={"/sys/block/md0/md/dev-sdc1/state": "spare"})
check("RAID 1 with spare", short(r["places"][0]), ("/data", "raid1", 3, 1, "ok", ""))
r = run(md("raid0", "ab"))
check("RAID 0", short(r["places"][0]), ("/data", "raid0", 2, 0, "ok", ""))

lv = node("vg-data", "lvm", "xfs", "/data", kname="dm-0")
disks = [node(f"sd{x}", "disk", children=[node(f"sd{x}1", "part", "LVM2_member", children=[lv])]) for x in "ab"]
check("LVM over two drives", short(run(disks)["places"][0]), ("/data", "LVM", 2, 0, "ok", ""))
crypt = node("luks", "crypt", "ext4", "/", kname="dm-1")
r = run([node("sda", "disk", children=[node("sda1", "part", "vfat", "/boot/efi"), node("sda2", "part", "crypto_LUKS", children=[crypt])]),
         node("sdb", "disk"), node("loop0", "disk")])
check("encrypted disk", [short(p) for p in r["places"]], [("Main disk", "single", 1, 0, "ok", "")])
check("drive not in use", [d["id"] for d in r["unused"]], ["sdb"])

b = "/sys/fs/btrfs/u1"
r = run([node("sda", "disk", "btrfs", "/data"), node("sdb", "disk", "btrfs")], files={f"{b}/devinfo/2/missing": "0"},
        folders={"/sys/fs/btrfs": ["features", "u1"], f"{b}/devices": ["sda", "sdb"],
                 f"{b}/allocation/data": ["flags", "raid1", "total_bytes"], f"{b}/devinfo": ["1", "2"]})
check("Btrfs RAID 1", [short(p) for p in r["places"]], [("/data", "Btrfs raid1", 2, 1, "ok", "")])
check("Btrfs, nothing unused", r["unused"], [])

ZFS = """  pool: tank
 state: ONLINE
config:

\tNAME            STATE     READ WRITE CKSUM
\ttank            ONLINE       0     0     0
\t  mirror-0      ONLINE       0     0     0
\t    /dev/sda1   ONLINE       0     0     0
\t    /dev/sdb1   ONLINE       0     0     0
\t  mirror-1      ONLINE       0     0     0
\t    /dev/sdc1   ONLINE       0     0     0
\t    /dev/sdd1   ONLINE       0     0     0
\tlogs
\t  /dev/sde1     ONLINE       0     0     0

errors: No known data errors

  pool: old
 state: DEGRADED
status: One or more devices could not be used because the label is missing or
\tinvalid.
  scan: resilver in progress since Thu Dec 24 10:00:00 2026
\t1.20T scanned at 500M/s, 600G issued at 250M/s, 4.00T total
\t150G resilvered, 14.65% done, 03:50:00 to go
config:

\tNAME                     STATE     READ WRITE CKSUM
\told                      DEGRADED     0     0     0
\t  raidz2-0               DEGRADED     0     0     0
\t    /dev/sdf1            ONLINE       0     0     0
\t    /dev/sdg1            ONLINE       0     0     0
\t    replacing-2          DEGRADED     0     0     0
\t      1234567890123      UNAVAIL      0     0     0  was /dev/sdx1
\t      /dev/sdh1          ONLINE       0     0     0
\t    /dev/sdi1            ONLINE       0     0     0

errors: No known data errors
"""
disks = [node(f"sd{x}", "disk", children=[node(f"sd{x}1", "part", "zfs_member")]) for x in "abcdefghi"]
r = run(disks, ZFS, f"tank\t{TB}\t{7 * TB}\nold\t{2 * TB}\t{6 * TB}\n")
p = {x["name"]: x for x in r["places"]}
check("ZFS, two mirrors", short(p["tank"]), ("tank", "2 x mirror", 4, 1, "ok", ""))
check("ZFS, sizes", (p["tank"]["raw"], p["tank"]["used"], p["tank"]["free"]), (16 * TB, TB, 7 * TB))
check("ZFS, repair of a RAIDZ2", short(p["old"]), ("old", "raidz2", 5, 2, "degraded", "Repair in progress, 14.65%"))
check("ZFS, missing drive", [(d["name"], d["state"]) for d in p["old"]["drives"] if d["state"] != "ok"], [("Missing drive", "unavail")])
check("no storage tools", run([])["places"], [])
sys.exit(failed > 0)
