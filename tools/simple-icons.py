#!/usr/bin/env python3
# Makes panel/icons.js from Simple Icons (https://simpleicons.org, CC0 1.0), only the icons
# that Hogwatch uses. Pinned version: 16.41.0. To make it again:
#   curl -sO https://registry.npmjs.org/simple-icons/-/simple-icons-16.41.0.tgz
#   (sha512-29nOUWjDlGmcPn2IOPbYRsvDDPnQgtI3WHv2Fm/BD4eVe8rtdf+h07v4rAEco0B/jx9H3vsFjPbKZzrbzs/xbQ==)
#   mkdir si && tar -xzf simple-icons-16.41.0.tgz -C si
#   python3 -I tools/simple-icons.py si/package
import json
import os
import re
import sys

VERSION = "16.41.0"
# program, origin or script name (lower case, no version number) -> icon
NAMES = {
    "node": "nodedotjs", "nodejs": "nodedotjs", "python": "python", "pythonw": "python",
    "ipython": "python", "docker": "docker", "dockerd": "docker", "containerd": "docker",
    "com.docker.backend": "docker", "docker desktop": "docker", "git": "git",
    "git-remote-https": "git", "ffmpeg": "ffmpeg", "ffprobe": "ffmpeg", "nvidia-smi": "nvidia",
    "nvidia-persistenced": "nvidia", "nvidia-powerd": "nvidia", "claude": "claude",
    "anthropic": "anthropic", "gemini": "googlegemini", "swift": "swift", "swift-frontend": "swift",
    "swiftc": "swift", "swift-build": "swift", "swift-plugin-server": "swift",
    "sourcekit-lsp": "swift", "xcodebuild": "xcode", "xcbbuildservice": "xcode",
    "sourcekitservice": "xcode", "postgres": "postgresql", "psql": "postgresql", "bun": "bun",
    "bunx": "bun", "deno": "deno", "cargo": "rust", "rustc": "rust", "rust-analyzer": "rust",
    "go": "go", "gopls": "go", "ruby": "ruby", "irb": "ruby", "java": "openjdk",
    "javac": "openjdk", "redis-server": "redis", "nginx": "nginx", "ollama": "ollama",
    "ollama_llama_server": "ollama", "chrome": "googlechrome", "google-chrome": "googlechrome",
    "google chrome": "googlechrome", "tailscale": "tailscale", "tailscaled": "tailscale",
    "jellyfin": "jellyfin", "bash": "gnubash", "-bash": "gnubash", "zsh": "zsh", "-zsh": "zsh",
    "vite": "vite", "npm": "npm", "npx": "npm", "pnpm": "pnpm", "pnpx": "pnpm", "yarn": "yarn",
    "tsc": "typescript", "tsserver": "typescript", "typescript": "typescript", "tsx": "typescript",
    "brew": "homebrew", "sqlite3": "sqlite", "mongod": "mongodb", "mysqld": "mysql",
    "electron": "electron", "gnome-terminal-server": "gnometerminal", "firefox": "firefox",
    "vim": "vim", "nvim": "neovim", "tmux": "tmux", "syncthing": "syncthing", "jupyter": "jupyter",
    "jupyter-lab": "jupyter", "uv": "uv", "uvx": "uv", "ghostty": "ghostty", "esbuild": "esbuild",
    "prettier": "prettier", "eslint": "eslint", "cursor": "cursor", "obsidian": "obsidian",
    "signal-desktop": "signal", "spotify": "spotify", "zoom": "zoom", "steam": "steam",
    "gimp": "gimp", "thunderbird": "thunderbird", "qbittorrent": "qbittorrent", "plex": "plex",
    "kodi": "kodi", "cmake": "cmake", "make": "make", "gmake": "make", "clang": "llvm",
    "clangd": "llvm", "lua": "lua", "perl": "perl", "php": "php", "htop": "htop", "curl": "curl",
    "wireguard": "wireguard", "wg-quick": "wireguard", "wezterm": "wezterm", "kitty": "kitty",
    "alacritty": "alacritty", "iterm2": "iterm2", "webpack": "webpack", "turbo": "turborepo",
    "next-server": "nextdotjs", "gnome-shell": "gnome", "gnome-session-binary": "gnome",
    "plasmashell": "kde", "snapd": "snapcraft", "flatpak": "flatpak", "cloudflared": "cloudflare",
    "ngrok": "ngrok", "zfs": "openzfs", "zpool": "openzfs", "tensorboard": "tensorflow",
    "@playwright/mcp": "nodedotjs", "vllm": "vllm", "immich": "immich", "nextcloud": "nextcloud",
    "1password": "1password", "bitwarden": "bitwarden", "raycast": "raycast", "zotero": "zotero",
    "github": "github", "gh": "github", "glab": "gitlab", "homebrew": "homebrew",
    "ubuntu": "ubuntu", "linux": "linux", "apple": "apple", "safari": "safari",
    "System": "apple",
}


def allowed(lic):
    """Icons with a share-alike, GPL or own licence are left out."""
    kind = (lic or {}).get("type", "CC0-1.0")
    return not (kind.startswith("GPL") or "-SA-" in kind or kind == "custom")


def main(folder):
    data = {x["slug"]: x for x in json.load(open(os.path.join(folder, "data", "simple-icons.json")))}
    icons, notes = {}, []
    for slug in sorted(set(NAMES.values())):
        if not allowed(data[slug].get("license")):
            continue
        svg = open(os.path.join(folder, "icons", slug + ".svg")).read()
        path = re.search(r' d="([^"]+)"', svg).group(1)
        icons[slug] = [data[slug]["hex"], path]
        if data[slug].get("license"):
            notes.append(f"- {data[slug]['title']} ({slug}): {data[slug]['license']['type']}, "
                         f"source {data[slug]['source']}")
    names = {k: v for k, v in NAMES.items() if v in icons}
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "panel")
    with open(os.path.join(here, "simple-icons-LICENSE"), "w") as f:
        f.write(f"Icons from Simple Icons {VERSION} (https://simpleicons.org).\n"
                "The logos are trademarks of their owners; see the Simple Icons DISCLAIMER.md.\n\n"
                "These icons have their own licence, as written in the Simple Icons data:\n"
                + "\n".join(notes) + "\n\nAll other icons and the collection:\n\n"
                + open(os.path.join(folder, "LICENSE.md")).read())
    out = os.path.join(here, "icons.js")
    with open(out, "w") as f:
        f.write(f"// Made by tools/simple-icons.py from Simple Icons {VERSION} (CC0 1.0, see\n"
                "// simple-icons-LICENSE). The logos are trademarks of their owners.\n")
        f.write("const SIMPLE_ICONS = " + json.dumps(icons, separators=(",", ":")) + ";\n")
        f.write("const ICON_NAMES = " + json.dumps(names, separators=(",", ":")) + ";\n")
    print(len(icons), "icons;", os.path.getsize(out), "bytes; left out:",
          sorted(set(NAMES.values()) - set(icons)))


main(sys.argv[1])
