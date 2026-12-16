"""Check the handover gate in an isolated temporary SQLite workspace."""

import os, tempfile, sys, json, time
from pathlib import Path

from fastapi.testclient import TestClient


def evaluate():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["DATABASE_URL"] = "sqlite:///" + tmp + "/claims.db"
        os.environ["FINDLY_ENGINE"] = "light"
        for key in ["FINDLY_HTTPS", "FINDLY_SETUP_KEY", "FINDLY_INVITE"]:
            os.environ.pop(key, None)
        from server.main import app, DB, Claim, rank
        from server.db import engine

        def signup(name):
            c = TestClient(app, headers={"x-findly": "1"})
            assert (
                c.post(
                    "/api/auth/register",
                    json={"name": name, "password": "fictional-" + name},
                ).status_code
                == 200
            )
            return c

        desk, student, finder = map(signup, ["reviewer", "student", "finder"])

        def op(c, action, **kw):
            return c.post("/api/action", json=dict(op=action, **kw))

        outcomes = []
        for i, (name, cat, loc, desc) in enumerate(rank.CAT["samples"]):
            report = op(
                finder,
                "post",
                title=name,
                category=cat,
                place=loc,
                description=desc,
                kind="found",
                at=int(time.time() * 1000) - 20000,
                secret="Fictional mark " + str(i),
            ).json()["id"]
            case = op(
                student, "claim", id=report, proof="Fictional mark " + str(i)
            ).json()["id"]

            def record(scenario, client, code, truth):
                r = op(client, "confirm", id=case, code=code)
                assert r.status_code in (200, 403, 409)
                outcomes.append(
                    dict(
                        case=i,
                        scenario=scenario,
                        expected=truth,
                        actual=r.status_code == 200,
                        status=r.status_code,
                    )
                )

            record("before approval", desk, "000000", False)
            assert (
                op(desk, "approve", id=case, note="Reviewed test fixture").status_code
                == 200
            )
            code = student.get("/api/state").json()["claims"][0]["code"]
            record("wrong actor", student, code, False)
            record(
                "incorrect code", desk, str((int(code) + 1) % 1000000).zfill(6), False
            )
            record("valid pickup", desk, code, True)
            record("second use", desk, code, False)
        correct = sum(v["expected"] == v["actual"] for v in outcomes)
        res = dict(
            total=len(outcomes),
            correct=correct,
            valid=sum(v["expected"] for v in outcomes),
            false_accepts=sum(v["actual"] and not v["expected"] for v in outcomes),
            false_rejects=sum(not v["actual"] and v["expected"] for v in outcomes),
            limitations="Scripted transitions only. All approvals are simulated. Does not measure human proof assessment or actual ownership.",
            decisions=outcomes,
        )
        (rank.BASE / "docs/verification.json").write_text(json.dumps(res, indent=2))
        print({k: v for k, v in res.items() if k != "decisions"})
        engine.dispose()


if __name__ == "__main__":
    evaluate()
