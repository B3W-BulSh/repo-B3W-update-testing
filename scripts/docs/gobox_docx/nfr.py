"""Builder of "04. Nonfunctional Requirements Specification.docx".

Structure follows the reference "04" of the FA25 document set (Wiegers layout):
introduction, overview and prioritization, constraints, external interfaces,
quality attributes, verification. Every statement comes from a repo source;
Vietnamese source text (AGENTS.md, docs/qa/pr-quality-gate.md, frontend/README.md,
database/README.md, docs/README.md) is translated faithfully into English.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

import yaml

from . import architecture
from . import markdown as md
from . import sources as src
from . import srs as srs_doc
from .specutil import cite, code, esc, front_matter
from .statusnote import status_note
from .style import DocBuilder

FILE_NAME = "04. Nonfunctional Requirements Specification.docx"
DOC_TITLE = "Nonfunctional Requirements Specification"

SRS = "docs/SRS.md"
AGENTS_MD = src.ROOT / "AGENTS.md"
GATE_MD = src.DOCS / "qa" / "pr-quality-gate.md"
DOCS_README = src.DOCS / "README.md"
FE_README = src.ROOT / "frontend" / "README.md"
DB_README = src.ROOT / "database" / "README.md"
WORKFLOWS = src.ROOT / ".github" / "workflows"
QA_PR = src.ROOT / "scripts" / "qa" / "qa-pr.ps1"

STATUS_WORDS = ("Not verified", "Not met", "Partly", "Met")  # longest match first
# SRS section 12 item about NFR targets.
NFR_OPEN_ISSUE = 9


# ---------------------------------------------------------------------------
# SRS section 9
# ---------------------------------------------------------------------------
@lru_cache(maxsize=None)
def quality_sections() -> list[dict]:
    """[{num, title, table}] for SRS 9.1 to 9.9, in order."""
    _, parts = srs_doc._split(src.srs_section("9"), 3)
    out = []
    for h, blks in parts:
        table = next(x for x in blks if isinstance(x, md.Table))
        out.append({"num": md.heading_number(h.text), "title": srs_doc._strip_num(h.text), "table": table})
    return out


def nfr_status(cell: str) -> str:
    """Leading status word of a "Status and evidence" cell ("**Met.** ..." -> "Met")."""
    text = md.plain_text(cell)
    for w in STATUS_WORDS:
        if text.startswith(w):
            return w
    raise ValueError(f"NFR status not recognised: {text[:40]!r}")


def nfr_rows() -> list[tuple[str, str, str, str]]:
    """(attribute, id, requirement, status) for every NFR of SRS section 9."""
    out = []
    for sec in quality_sections():
        for r in sec["table"].rows:
            out.append((sec["title"], md.plain_text(r[0]), md.plain_text(r[1]), nfr_status(r[2])))
    return out


# ---------------------------------------------------------------------------
# Translations (Vietnamese sources -> English)
# ---------------------------------------------------------------------------
# AGENTS.md section 3, table "Đã sửa | Lệnh | Đạt khi" (first cell is the key).
AGENTS_ROWS_EN = {
    "backend/": ("`backend/`",
                   "`dotnet build backend/SelfStorageSystem.sln`, then `dotnet test backend/SelfStorageSystem.sln "
                   "--filter \"Category!=Quarantine&Category!=LiveSql\"`",
                   "0 build errors, 0 test failures"),
    "frontend/": ("`frontend/`", "in `frontend/`: `npm run lint`, `npm test`, `npm run build`",
                    "all three exit with code 0"),
    "database/": ("`database/`", "`scripts/sync-team-db.ps1` twice in a row",
                    "neither run reports an error"),
    "PR level A, B, C": ("PR level A, B or C under pr-quality-gate (user flows, API, `database/`, payments, "
                         "check-in, permissions)",
                         "`./scripts/qa/qa-pr.ps1 -Branch <branch>`: fresh install, upgrade, tests, lint, build, "
                         "e2e in a temporary environment",
                         "exit code 0; paste the report into the PR"),
    "Chỉ tài liệu": ("Documentation only",
                     "relative links in the changed files still point to existing files",
                     "no broken link"),
}

RISK_ROWS_EN = {
    "D": ("Documentation", "Only `docs/`, `*.md`, SRS",
          "Check links; check against the sources (docs/API_CONTRACT.md, docs/DB_SCHEMA.md, "
          "docs/ROLES_AND_PERMISSIONS.md, issues, decisions)"),
    "T": ("Test", "Only xUnit tests, e2e, QA scripts",
          "Run the new test 3 times in a row on `dev`; mutation check (section 6 of the gate document)"),
    "A": ("Frontend", "`frontend/`",
          "`qa-pr.ps1`: lint, unit test, build, e2e and API smoke; no console error on the changed screen"),
    "B": ("Backend", "`backend/`, no schema change",
          "`qa-pr.ps1`: `dotnet test` including LiveSql on a temporary DB, e2e and API smoke"),
    "C": ("High risk", "`database/`, payments, check-in, auth, permissions, money",
          "As B, plus `-Scope All`: fresh-install DB, second run, upgrade from `dev`. Try merging with other open "
          "PRs in the same area. The Tester tries the main flow by hand"),
}

GATES_EN = (
    "**CI is green** on the PR head commit, and that commit already contains the latest `dev`.",
    "**Independent review:** an agent or a person who did not write the PR has reviewed it; no serious issue is left unresolved.",
    "**QA by risk level** (the table below), run on the result of merging `dev` into the PR, with the QA report posted on the PR.",
    "**The Tester decides:** reads the review and the QA report, tests by hand when needed, approves the UX if the PR has the U flag, then merges.",
)

QA_STEPS_EN = (
    "Create a temporary worktree from the PR head commit and merge `dev` into it; stop on a conflict.",
    "Decide the scope with `-Scope`: `Auto` (default) from the files the PR changes against `dev`; `All`: "
    "`database/`, `backend/`, `frontend/` and full e2e; `Database`: step 3 only; `Backend`: step 4 only, on a "
    "new temporary DB; `BackendDb`: steps 3 and 4; `Api`: steps 3, 4 and the Playwright project `api`, with "
    "no Vite and no Chromium.",
    "`database/`: fresh install, a second run, and an upgrade from a DB built with the scripts of `dev`.",
    "`backend/`: `dotnet test` including LiveSql (without `Quarantine`). If step 3 ran, reuse the freshly "
    "installed DB and run again; no third DB is built.",
    "`frontend/`: `npm ci`, lint, unit test, build.",
    "With `backend/` or `frontend/`: run the backend (port 51393) and Vite (port 5181), then run the Playwright "
    "projects `chromium` and `api` with 4 workers (change with `-Workers`). No screenshots, no video. When Vite "
    "has just started and many workers run (16 workers on a 32-thread machine), a different test times out each "
    "time; with 4 workers, two runs from a cold Vite both passed.",
    "Cleanup: stop only the processes the script created (matching both PID and start time); delete only "
    "databases named `GoBox_QA_<32 hex>`; remove only folders that git records as worktrees of the repository.",
)
QA_STEPS_COUNT = 7

QA_EXIT_EN = (
    ("0", "every automatic step passed"),
    ("1", "a step failed, or the merge of `dev` has a conflict"),
    ("2", "the script stopped because of its own error, for example it could not fetch the PR or create the "
          "worktree; the report states `Result: ERROR` with the reason"),
)

LIMITS_NOT_RUN_EN = ("the `database/` scripts", "the LiveSql tests", "e2e and API smoke")
LIMITS_PLANNED_EN = (
    "a CI job that builds a SQL Server container to run `sync-team-db.ps1 -Fresh`, a second run and the LiveSql "
    "tests (the runner must be checked for `pwsh` and `sqlcmd`)",
    "a job that runs `npm run test:api`",
    "a job that checks Markdown and links for level D PRs",
)

QA_REQUIRES_EN = ("git, .NET 8 SDK, Node 22.12+, SQL Server with Windows authentication and `sqlcmd`, a "
                  "Playwright browser (`npx playwright install chromium`) or the variable `PW_CHROMIUM_PATH`. "
                  "The LiveSql tests always connect to `Server=localhost` (hard-coded in the tests), whatever "
                  "`-SqlServer` says.")
QA_MORE_EN = (
    "Backend configuration: the script builds `appsettings.json` from the `appsettings.example.json` of the PR, "
    "with a random `JwtSettings:Secret` and a random SePay `ApiKey`. The mail settings of the example file are "
    "placeholders, so in the Development environment the backend only logs mail and does not send it. The "
    "script does not use the real `appsettings.json` of the machine.",
    "Optional environment variables: `QA_OUT` (folder of the report and logs, default `%TEMP%\\gobox-qa\\<Name>`); "
    "`QA_APPSETTINGS` (your own `appsettings.json`, used instead of the example; its mail and payment settings "
    "are used as they are, so a file with real keys must not be passed; the script does not print its content).",
    "QA report: the script writes `qa-report.md` with the PR head commit, the `dev` commit, the number of `dev` "
    "commits the PR lacks, the scope and a table with the result of each step. The agent pastes it into a PR "
    "comment and adds: the checks specific to the risk level (mutation check, manual test, DOM check of the "
    "changed screen), the issue number of each bug found, and the steps skipped with the reason.",
)
QA_TMPDB_EN = ("The temporary databases do not use the prefix `GoBox_Test_`, because the LiveSql tests delete "
               "databases with that name after 30 minutes.")

# frontend/README.md and database/README.md (Vietnamese), environment facts.
FE_ENV_EN = (
    "Requires Node.js 22.12+ and npm (frontend/README.md).",
    "The frontend builds on its own, but login, storage data, rentals, payments, administration and realtime "
    "need the backend running with a correctly configured database. The frontend does not start or replace "
    "the backend (frontend/README.md).",
    "The backend must allow the frontend origin through CORS (default `http://localhost:5173`). Vite stops if "
    "the port is taken and does not jump to another port; for another port use `--port <port>` and update the "
    "CORS and Google origins accordingly (frontend/README.md).",
    "`VITE_*` variables are sent to the browser, so no backend secret may be put in them. Google sign-in needs "
    "a valid client ID and a registered origin (frontend/README.md).",
)
DB_ENV_EN = (
    "The SQL scripts are for the local SQL Server of the team's demo machines. Run PowerShell at the repository "
    "root with Windows Authentication and sqlcmd ODBC. Not for production. Do not share backups, appsettings or "
    "real customer data through Git (database/README.md).",
)
DEPLOY_EN = ("Deleted on 18/12/2026: the team does not deploy and runs locally with SQL Server only "
             "(docs/README.md, section \"Đường dẫn cũ\" = old paths, row of `docs/DEPLOY_PLAN.md` and "
             "`docs/SUPABASE_MIGRATION_PLAN.md`).")


def _check_count(name: str, got: int, want: int):
    if got != want:
        raise ValueError(f"{name}: the source has {got} items but the translation has {want}; "
                         "update the English text in nfr.py")


@lru_cache(maxsize=None)
def agents_table() -> md.Table:
    blocks = md.section(md.parse(src.read(AGENTS_MD)).blocks, "3")
    return next(x for x in blocks if isinstance(x, md.Table))


@lru_cache(maxsize=None)
def gate_doc() -> list:
    return md.parse(src.read(GATE_MD)).blocks


def agents_rows() -> list[list[str]]:
    t = agents_table()
    _check_count("AGENTS.md section 3 table", len(t.rows), len(AGENTS_ROWS_EN))
    rows = []
    for r in t.rows:
        key = md.plain_text(r[0])
        key = "PR level A, B, C" if key.startswith("PR mức A, B, C") else key
        if key not in AGENTS_ROWS_EN:
            raise KeyError(f"AGENTS.md row without translation: {key!r}")
        rows.append(list(AGENTS_ROWS_EN[key]))
    return rows


def risk_rows() -> list[list[str]]:
    sec = md.section(gate_doc(), "2")
    t = next(x for x in sec if isinstance(x, md.Table))
    _check_count("pr-quality-gate risk table", len(t.rows), len(RISK_ROWS_EN))
    rows = []
    for r in t.rows:
        letter = md.plain_text(r[0])[0]
        lvl, what, when_qa = RISK_ROWS_EN[letter]
        rows.append([f"**{letter}** – {lvl}", what, when_qa])
    return rows


def check_gate_sources():
    sec = md.section(gate_doc(), "1")
    lst = next(x for x in sec if isinstance(x, md.ListBlock) and x.ordered)
    _check_count("pr-quality-gate section 1 gates", len(lst.items), len(GATES_EN))
    # the numbered steps are split in two lists by a paragraph (numbering continues)
    steps = [i for x in md.section(gate_doc(), "5") if isinstance(x, md.ListBlock) and x.ordered for i in x.items]
    _check_count("pr-quality-gate section 5 steps", len(steps), QA_STEPS_COUNT)
    _check_count("pr-quality-gate qa-pr steps (translation)", len(QA_STEPS_EN), QA_STEPS_COUNT)
    lim = md.section(gate_doc(), "9")
    _check_count("pr-quality-gate section 9 paragraphs", sum(isinstance(x, md.Paragraph) for x in lim), 2)
    lists = [x for x in lim if isinstance(x, md.ListBlock)]
    _check_count("pr-quality-gate section 9 lists", len(lists), 2)
    _check_count("pr-quality-gate section 9 \"not run\" items", len(lists[0].items), len(LIMITS_NOT_RUN_EN))
    _check_count("pr-quality-gate section 9 \"planned\" items", len(lists[1].items), len(LIMITS_PLANNED_EN))


# ---------------------------------------------------------------------------
# CI workflows (YAML)
# ---------------------------------------------------------------------------
def workflow_rows() -> list[list[str]]:
    rows = []
    for p in sorted(WORKFLOWS.glob("*.yml")):
        wf = yaml.safe_load(src.read(p))
        on = wf.get("on", wf.get(True)) or {}
        trig = []
        for ev, cfg in on.items():
            br = (cfg or {}).get("branches") if isinstance(cfg, dict) else None
            trig.append(f"{ev}" + (f" ({', '.join(br)})" if br else ""))
        for job, jd in wf["jobs"].items():
            steps = []
            for s in jd.get("steps", []):
                if "run" in s:
                    run = str(s["run"]).strip()
                    one = " ".join(run.split())
                    short = "\n" not in run and len(one) <= 110
                    if s.get("name"):
                        steps.append(f"{s['name']}: {one}" if short else s["name"])
                    else:
                        steps.append(one if short else one[:107] + "...")
                elif "uses" in s:
                    steps.append(f"{s['name']} ({s['uses']})" if s.get("name") else f"uses {s['uses']}")
            rows.append([code(f"{p.name}"), code(job), esc(", ".join(trig)), "<br>".join(esc(x) for x in steps)])
    return rows


# ---------------------------------------------------------------------------
def build(out_path: Path) -> list[tuple[str, str]]:
    check_gate_sources()
    b = DocBuilder()
    front_matter(b, DOC_TITLE,
                 f"First version, generated from {SRS} (version {src.srs_info()['Document version']}), "
                 "docs/qa/pr-quality-gate.md, AGENTS.md and the README files named in the References.",
                 subject="SWP391 Nonfunctional Requirements (FPT University, FA25 template layout)")
    rows_all = nfr_rows()

    # ------------------------------------------------------------------ 1
    b.heading(1, "1. Introduction")
    b.heading(2, "1.1. Purpose")
    s9 = src.srs_section("9")
    b.blocks([x for x in s9 if isinstance(x, md.Paragraph)][:1])
    cite(b, f"{SRS} section 9 (introduction); purpose of the whole specification: {SRS} section 1.1")
    b.heading(2, "1.2. Document Conventions")
    counts = {p: sum(1 for k in src.srs_ids() if k.startswith(p + "-")) for p in ("NFR", "FR", "BR", "UC")}
    b.table(["Prefix", "Meaning", "Defined in", "IDs in the SRS"],
            [[code("NFR-nn"), "Nonfunctional requirement. The ID carries no category; the category is the "
              "SRS subsection that holds the requirement.", f"{SRS} section 9", str(counts["NFR"])],
             [code("FR-x-nn"), "Functional requirement (x = flow number or C for common functions).",
              f"{SRS} section 4", str(counts["FR"])],
             [code("BR-XXX-nn"), "Business rule.", f"{SRS} section 5", str(counts["BR"])],
             [code("UC-nn"), "Use case.", f"{SRS} section 3.2", str(counts["UC"])]],
            widths=[1500, 4350, 2100, 1100], small=True)
    cite(b, f"{SRS} sections 1.3 (\"FR / NFR / BR\"), 3.2, 4, 5 and 9")
    intro = md.plain_text([x for x in s9 if isinstance(x, md.Paragraph)][0].text)
    b.paragraph(re.search(r"IDs NFR-01 to NFR-12.*$", intro, re.S).group(0))
    cite(b, f"{SRS} section 9 (introduction)")
    b.heading(2, "1.3. Project Scope and System Overview")
    b.blocks(src.srs_section("1.2"))
    perspective = src.srs_section("2.1")
    b.blocks(perspective[:1])
    nodes = architecture.srs_flowchart()["nodes"]
    b.bullet_list([f"{n['label']}" for k, n in nodes.items() if k in ("FE", "API", "DB")])
    b.blocks(src.srs_section("2.2"), table_opts=lambda t: {"widths": [1800, 1800, 3450, 2000], "small": True})
    cite(b, f"{SRS} sections 1.2, 2.1 and 2.2")
    b.heading(2, "1.4. References")
    b.blocks(src.srs_section("1.4"))
    cite(b, f"{SRS} section 1.4")
    b.paragraph("Further sources used by this document:")
    b.table(["Source", "Used for"],
            [[code(SRS), "Requirements, constraints, interfaces, quality attributes (sections 1, 2, 8, 9, 12)"],
             [code("docs/qa/pr-quality-gate.md"), "Quality gates and the QA script of pull requests"],
             [code("AGENTS.md"), "Checks to run before a push (section 3)"],
             [code(".github/workflows/*.yml"), "Continuous integration jobs"],
             [code("scripts/qa/qa-pr.ps1"), "Parameters and steps of the QA script"],
             [code("frontend/README.md"), "Frontend environment facts"],
             [code("database/README.md"), "Database environment facts"],
             [code("docs/README.md"), "Team decision of 18/12/2026 on deployment"]],
            widths=[3700, 5350], small=True)

    # ------------------------------------------------------------------ 2
    b.heading(1, "2. Nonfunctional Requirements Overview and Prioritization")
    rows = []
    totals = {w: 0 for w in STATUS_WORDS}
    for sec in quality_sections():
        mine = [r for r in rows_all if r[0] == sec["title"]]
        st = {w: sum(1 for r in mine if r[3] == w) for w in STATUS_WORDS}
        for w in STATUS_WORDS:
            totals[w] += st[w]
        rows.append([f"{sec['num']} {esc(sec['title'])}", ", ".join(code(r[1]) for r in mine), str(len(mine)),
                     str(st["Met"]), str(st["Partly"]), str(st["Not met"]), str(st["Not verified"])])
    rows.append(["**Total**", "", f"**{len(rows_all)}**"] + [f"**{totals[w]}**" for w in
                                                              ("Met", "Partly", "Not met", "Not verified")])
    b.table(["Quality attribute (SRS section)", "NFR IDs", "Count", "Met", "Partly", "Not met", "Not verified"],
            rows, widths=[2000, 3050, 700, 650, 800, 900, 950], small=True)
    cite(b, f"{SRS} section 9 (status word at the start of each \"Status and evidence\" cell)")
    status_note(b)
    b.paragraph("The SRS gives no priority to individual nonfunctional requirements. Its priority levels apply to "
                "functional flows: " + " ".join(md.plain_text(x.text) for x in src.srs_section("1.5")[0].items))
    cite(b, f"{SRS} section 1.5")
    b.gaps.append(("Priority of each nonfunctional requirement", f"{SRS} section 1.5"))
    b.note(f"Not covered in the current documentation; see {SRS} section 1.5")

    # ------------------------------------------------------------------ 3
    b.heading(1, "3. Design and Implementation Constraints")
    b.heading(2, "3.1. Design and Implementation Constraints")
    b.blocks(src.srs_section("2.4"))
    cite(b, f"{SRS} section 2.4")
    b.heading(2, "3.2. Operating Environment")
    b.blocks(src.srs_section("2.3"))
    cite(b, f"{SRS} section 2.3")
    b.label("Frontend (translated from Vietnamese)")
    b.bullet_list(list(FE_ENV_EN))
    b.label("Database (translated from Vietnamese)")
    b.bullet_list(list(DB_ENV_EN))
    cite(b, "frontend/README.md; database/README.md")
    b.heading(2, "3.3. Assumptions and Dependencies")
    b.blocks(src.srs_section("2.5"))
    cite(b, f"{SRS} section 2.5")
    b.heading(2, "3.4. Deployment")
    b.paragraph("Deployment: local SQL Server only; no cloud deployment (team decision 18/12/2026).")
    b.paragraph(DEPLOY_EN)
    cite(b, "docs/README.md (row \"docs/DEPLOY_PLAN.md\"); translated from Vietnamese")

    # ------------------------------------------------------------------ 4
    b.heading(1, "4. External Interface Requirements")
    for k, (num, title) in enumerate((("8.1", "User Interfaces"), ("8.2", "Software Interfaces"),
                                      ("8.3", "Communication Interfaces")), start=1):
        b.heading(2, f"4.{k}. {title}")
        b.blocks(src.srs_section(num), table_opts=lambda t: {"widths": [1700, 3000, 4350], "small": True})
        cite(b, f"{SRS} section {num}")

    # ------------------------------------------------------------------ 5
    b.heading(1, "5. Quality Attributes Specification")
    for k, sec in enumerate(quality_sections(), start=1):
        b.heading(2, f"5.{k}. {sec['title']}")
        t = sec["table"]
        b.table(list(t.header), t.rows, widths=[850, 4400, 3800], small=True)
        cite(b, f"{SRS} section {sec['num']}")
        status_note(b)

    # ------------------------------------------------------------------ 6
    b.heading(1, "6. Verification of Nonfunctional Requirements")
    b.paragraph("This section states how quality is checked at present, as written in the repository. It does "
                "not add checks.")
    b.heading(2, "6.1. Continuous Integration")
    b.table(["Workflow file", "Job", "Runs on", "Steps"], workflow_rows(),
            widths=[1700, 1300, 1700, 4350], small=True)
    cite(b, ".github/workflows/backend-ci.yml; frontend-ci.yml; branch-policy.yml")
    b.paragraph("Requirement NFR-11: " + esc(src.srs_ids()["NFR-11"]))
    cite(b, f"{SRS} section 9.7")
    b.heading(2, "6.2. Checks Before a Push")
    b.table(["Changed area", "Command", "Passes when"], agents_rows(), widths=[2400, 4200, 2450], small=True)
    cite(b, "AGENTS.md section 3 (translated from Vietnamese)")
    b.heading(2, "6.3. Pull Request Quality Gates")
    b.paragraph("A pull request enters `dev` only after all four gates, in this order:")
    b.numbered_list([md.ListItem(x) for x in GATES_EN])
    b.paragraph("Agents do not merge, do not approve in place of the Tester and do not use admin rights to "
                "bypass the gates.")
    b.label("QA by risk level")
    b.table(["Level", "When", "Required QA"], risk_rows(), widths=[1700, 2700, 4650], small=True)
    b.paragraph("A pull request that touches several kinds takes the highest level. A pull request that changes "
                "what users see or how they operate has the U flag and, in addition, needs the Tester's UX approval.")
    cite(b, "docs/qa/pr-quality-gate.md sections 1 and 2 (translated from Vietnamese)")
    b.heading(2, "6.4. QA Script")
    b.paragraph("`scripts/qa/qa-pr.ps1 -Pr <number>` (or `-Branch <name>`) runs the checks on a temporary worktree and temporary "
                "databases. It does not push, merge or change the PR branch. Steps:")
    b.numbered_list([md.ListItem(x) for x in QA_STEPS_EN])
    b.table(["Exit code", "Meaning"], [[code(c), t] for c, t in QA_EXIT_EN], widths=[1500, 7550], small=True)
    b.paragraph("Requires: " + QA_REQUIRES_EN)
    b.paragraph(QA_TMPDB_EN)
    b.bullet_list(list(QA_MORE_EN))
    cite(b, "docs/qa/pr-quality-gate.md section 5; scripts/qa/qa-pr.ps1 (translated from Vietnamese)")
    b.heading(2, "6.5. Current Limits")
    b.paragraph("CI does not yet run:")
    b.bullet_list(list(LIMITS_NOT_RUN_EN))
    b.paragraph("These parts therefore depend on the QA script of section 6.4. Planned later (#265):")
    b.bullet_list(list(LIMITS_PLANNED_EN))
    cite(b, "docs/qa/pr-quality-gate.md section 9 (translated from Vietnamese)")
    b.heading(2, "6.6. Status of the Requirements")
    rows = []
    for w in ("Not met", "Partly", "Not verified", "Met"):
        ids = [r[1] for r in rows_all if r[3] == w]
        rows.append([w, str(len(ids)), ", ".join(code(i) for i in ids)])
    b.table(["Status in the SRS", "Count", "NFR IDs"], rows, widths=[1800, 900, 6350], small=True)
    cite(b, f"{SRS} section 9 (status word at the start of each \"Status and evidence\" cell)")
    status_note(b)

    # ------------------------------------------------------------ Appendix
    b.heading(1, "Appendix A. Open Issues")
    items = next(x for x in src.srs_section("12") if isinstance(x, md.ListBlock)).items
    b.table(["#", "Open issue"], [[str(NFR_OPEN_ISSUE), items[NFR_OPEN_ISSUE - 1].text]],
            widths=[600, 8450], small=True)
    cite(b, f"{SRS} section 12 (item {NFR_OPEN_ISSUE})")

    b.finish_toc()
    b.save(out_path)
    return b.gaps
