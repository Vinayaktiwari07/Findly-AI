from pathlib import Path
from secrets import token_urlsafe
import os

p = Path(__file__).resolve().parents[1] / ".env"
if p.exists():
    raise SystemExit("Your existing .env was left untouched.")
with os.fdopen(os.open(p, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as f:
    for k in ["DB_PASSWORD", "FINDLY_SETUP_KEY", "FINDLY_INVITE"]:
        f.write(k + "=" + token_urlsafe(26) + "\n")
print(
    "Created .env locally. Keep the database password and setup key private. Share the invite only with authorized campus members."
)
