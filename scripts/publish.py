"""First push only. Whitelist the shipped files so personal uploads never get staged."""

import os, subprocess, hashlib, json, shutil, sys, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(*cmd, read=False):
    result = subprocess.run(
        list(cmd),
        check=True,
        text=True,
        stdout=subprocess.PIPE if read else None,
        cwd=ROOT,
    )
    return result.stdout.strip() if read else None


def verified_files():
    items = json.loads((ROOT / "release.json").read_text("utf8"))
    files = []
    for name, digest in items.items():
        f = ROOT / name
        if (
            not f.resolve().is_relative_to(ROOT)
            or name.startswith((".", "/"))
            and name not in {".dockerignore", ".gitignore", ".github/workflows/ci.yml"}
        ):
            raise SystemExit("Invalid release path.")
        if any(
            p in {"data", "uploads", "backups", ".venv", ".git", "node_modules"}
            for p in Path(name).parts
        ) or f.suffix in {".db", ".sqlite", ".sqlite3", ".env"}:
            raise SystemExit("Refusing to stage private data.")
        if not f.is_file() or hashlib.sha256(f.read_bytes()).hexdigest() != digest:
            raise SystemExit(
                "Changed or missing release file: "
                + name
                + ". Review it before publishing manually."
            )
        files.append(name)
    return files + ["release.json"]


def publish():
    if not all(shutil.which(x) for x in ["gh", "git"]):
        sys.exit("Install Git and GitHub CLI. Reopen this window after installation.")
    if (ROOT / ".git").exists():
        sys.exit(
            "This folder is already a Git repository. No changes made. See README.md for recovery or later pushes."
        )
    files = verified_files()
    if subprocess.run(
        ["gh", "auth", "status", "--hostname", "github.com"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ).returncode:
        run(
            "gh",
            "auth",
            "login",
            "--hostname",
            "github.com",
            "--web",
            "--git-protocol",
            "https",
        )
    username = run(
        "gh", "api", "--hostname", "github.com", "user", "--jq", ".login", read=True
    )
    uid = run("gh", "api", "--hostname", "github.com", "user", "--jq", ".id", read=True)
    if not re.fullmatch("[A-Za-z0-9-]+", username) or not uid.isdigit():
        sys.exit("Check your GitHub account.")
    if username.casefold() != "Vinayaktiwari07".casefold():
        sys.exit(
            "Expected Vinayaktiwari07. Run gh auth switch --user Vinayaktiwari07 or gh auth login and try again."
        )
    slug = input("New private repository name [Findly-AI]: ").strip() or "Findly-AI"
    if not re.fullmatch("[A-Za-z0-9][A-Za-z0-9_.-]{0,80}", slug):
        sys.exit("Choose a simple repository name.")
    target = username + "/" + slug
    if (
        subprocess.run(
            ["gh", "repo", "view", target],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        ).returncode
        == 0
    ):
        sys.exit("This repository already exists. Run again and choose a new name.")
    print("Destination: https://github.com/" + target + " (private)")
    print(
        "Only "
        + str(len(files))
        + " verified release files will be included. The database, passwords and private uploads are excluded."
    )
    if input("Type YES to create this private repository and push: ").strip() != "YES":
        return
    run("git", "init", "-b", "main")
    run("git", "config", "--local", "user.name", username)
    run(
        "git",
        "config",
        "--local",
        "user.email",
        uid + "+" + username + "@users.noreply.github.com",
    )
    run(
        "git",
        "config",
        "--local",
        "credential.https://github.com.helper",
        "!gh auth git-credential",
    )
    for i in range(0, len(files), 30):
        run("git", "add", "--", *files[i : i + 30])
    staged = run("git", "diff", "--cached", "--name-only", read=True).splitlines()
    if set(staged) != set(files):
        sys.exit("The staged files differ from the release. Publication stopped.")
    run(
        "git",
        "commit",
        "-m",
        "Build Findly AI campus matching, QR tags and verified handover",
    )
    run(
        "gh",
        "repo",
        "create",
        target,
        "--private",
        "--source",
        ".",
        "--remote",
        "origin",
        "--push",
    )
    local = run("git", "rev-parse", "HEAD", read=True)
    remote = run("git", "ls-remote", "origin", "refs/heads/main", read=True).split()
    if not remote or remote[0] != local:
        sys.exit("Remote verification incomplete. Check your GitHub repository.")
    print("Verified push: https://github.com/" + target)


if __name__ == "__main__":
    os.chdir(ROOT)
    try:
        publish()
    except subprocess.CalledProcessError:
        sys.exit(
            "GitHub action did not finish. Check the preceding message and see README.md. No force push is used."
        )
