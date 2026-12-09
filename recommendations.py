#!/usr/bin/env python3
"""Owner-recommendation tracking — one numbered spine, generated checklist, lossless ingest.

Spec: /home/team/shared/recommendation-tracking-spec.md

    recommendations.py check [--notes PATH]
    recommendations.py checklist --build v68 [--out PATH]
    recommendations.py ingest reply.txt [--build v65] [--date YYYY-MM-DD] [--force]

`check` exits 1 when any item is malformed or when a non-PASS item is neither
accounted for in the release notes nor explicitly deferred. `ingest` exits 1
while any NB/Fail/Pass paragraph in an owner reply is not attached to an R#.
"""

import argparse
import datetime
import json
import os
import re
import sys

STATUSES = ("OPEN", "PASS", "FIXED_UNPROVEN", "KNOWN_NOT_FIXABLE", "DEFERRED")
REQUIRED = ("id", "title", "owner_words", "source", "status")
HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SPINE = os.path.join(HERE, "owner-recommendations.json")

ID_RE = re.compile(r"\b([RK]\d+)\b")

IMPERATIVE = re.compile(
    r"^(?:please\s+)?(?:fix|repair|change|remove|make|add|put|move|improve|ensure|"
    r"show|give|clarify|reduce|increase|delete|rename|replace|update|use|keep|stop|"
    r"set|allow|let|hide|turn|swap|check|correct|adjust|display|include|restore|"
    r"reorder|simplify|widen|shorten|state|tell)\b",
    re.I,
)


# --------------------------------------------------------------------------- io


def load_spine(path):
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, list):
        raise SystemExit("%s: expected a JSON list of items" % path)
    return data


def save_spine(path, items):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def build_num(build):
    """'v68' / 'vc68' / '68' -> 68. Anything else -> -1 (unknown, sorts first)."""
    if not build:
        return -1
    m = re.search(r"(\d+)", str(build))
    return int(m.group(1)) if m else -1


def id_key(item_id):
    return (0 if item_id.startswith("R") else 1, int(re.sub(r"\D", "", item_id)))


def counts(items):
    out = {"pass": 0, "unproven": 0, "open": 0, "known": 0, "deferred": 0}
    for it in items:
        s = it.get("status")
        if s == "PASS":
            out["pass"] += 1
        elif s == "FIXED_UNPROVEN":
            out["unproven"] += 1
        elif s == "OPEN":
            out["open"] += 1
        elif s == "KNOWN_NOT_FIXABLE":
            out["known"] += 1
        elif s == "DEFERRED":
            out["deferred"] += 1
    return out


def summary_line(items):
    c = counts(items)
    line = "%d items: %d pass, %d unproven, %d open, %d known" % (
        len(items),
        c["pass"],
        c["unproven"],
        c["open"],
        c["known"],
    )
    if c["deferred"]:
        line += ", %d deferred" % c["deferred"]
    return line


# ------------------------------------------------------------------------ check


def cmd_check(args):
    items = load_spine(args.spine)
    problems = []

    seen = {}
    for it in items:
        item_id = str(it.get("id", "?"))
        if item_id in seen:
            problems.append("%s is a duplicate id" % item_id)
        seen[item_id] = it

        for key in REQUIRED:
            if not str(it.get(key, "")).strip():
                problems.append("%s has no %s" % (item_id, key))

        status = it.get("status")
        if status not in STATUSES:
            problems.append("%s has an invalid status %r" % (item_id, status))
            continue
        if status == "PASS":
            if not it.get("last_tested_build"):
                problems.append("%s is PASS but has no last_tested_build" % item_id)
            if not it.get("pass_date"):
                problems.append("%s is PASS but has no pass_date" % item_id)
        if status == "DEFERRED" and not str(it.get("deferred_reason", "")).strip():
            problems.append("%s is DEFERRED but has no deferred_reason" % item_id)

    # ids are contiguous within each prefix: R1..Rn, K1..Km
    for prefix in ("R", "K"):
        nums = sorted(
            int(re.sub(r"\D", "", i))
            for i in seen
            if i.startswith(prefix) and re.fullmatch(prefix + r"\d+", i)
        )
        if nums and nums != list(range(1, len(nums) + 1)):
            problems.append(
                "%s ids are not contiguous: %s"
                % (prefix, ", ".join("%s%d" % (prefix, n) for n in nums))
            )

    # the check that stops a fix being quietly dropped from a build
    notes = ""
    if args.notes:
        if not os.path.exists(args.notes):
            problems.append("release notes not found: %s" % args.notes)
        else:
            with open(args.notes, encoding="utf-8") as fh:
                notes = fh.read()

    unaccounted = []
    for it in items:
        item_id = it["id"]
        status = it.get("status")
        if status in ("PASS", "KNOWN_NOT_FIXABLE", "DEFERRED"):
            continue
        if not re.search(r"\b" + re.escape(item_id) + r"\b", notes):
            unaccounted.append(it)

    for it in unaccounted:
        problems.append(
            "%s (%s) is not accounted for in the release notes: %s"
            % (it["id"], it["status"], it["title"])
        )

    for line in problems:
        print("FAIL " + line)
    print(summary_line(items))

    if problems:
        print(
            "%d problem(s) — the build does not account for %d open item(s)"
            % (len(problems), len(unaccounted))
        )
        return 1
    print("OK — every open item is carried by the release notes or deferred")
    return 0


# -------------------------------------------------------------------- checklist


def cmd_checklist(args):
    items = sorted(load_spine(args.spine), key=lambda it: id_key(it["id"]))
    build = args.build or "the next build"

    out = []
    out.append("# NoteSnap %s — owner device checklist" % build)
    out.append("")
    out.append(
        "Every step carries the number of the recommendation it tests. Reply with the "
        "number and **Pass / Fail / NB** — a reply without the number cannot be recorded "
        "(`recommendations.py ingest` refuses it)."
    )
    out.append("")

    steps = [it for it in items if it.get("status") in ("OPEN", "FIXED_UNPROVEN")]
    out.append("## Steps — %d to test" % len(steps))
    out.append("")
    for n, it in enumerate(steps, 1):
        out.append("%d. **%s**  %s" % (n, it["id"], it["title"]))
        if it["status"] == "FIXED_UNPROVEN":
            out.append(
                "   - ships in %s — not yet seen on a phone, so test it"
                % (it.get("last_tested_build") or "an earlier build")
            )
        # Prefer what the user should see NOW. `owner_words` is the historic
        # complaint, which stops being a usable test instruction the moment the
        # fix changes the gesture — R20 asked for "press and hold", we shipped a
        # visible button, and a checklist still telling the owner to long-press
        # would reproduce the very failure the fix removes.
        expected = it.get("shouldSee") or it["owner_words"]
        out.append("   - SHOULD SEE: \"%s\"" % " ".join(expected.split()))
        # What a fail looks like, in the same words the step is judged by: the
        # owner replies "Fail" and a screenshot, so the step has to say which
        # picture counts as the fail before he takes it.
        if it.get("failure"):
            out.append("   - FAILURE LOOKS LIKE: %s" % " ".join(it["failure"].split()))
        out.append("   - from: %s" % it["source"])
        if it.get("notes"):
            out.append("   - note: %s" % " ".join(it["notes"].split()))
        out.append("   - Result: Pass / Fail / NB")
        out.append("")

    passed = [it for it in items if it.get("status") == "PASS"]
    out.append("## Confirmed working on a device — no need to re-test (%d)" % len(passed))
    out.append("")
    for it in passed:
        out.append(
            "- **%s** %s — passed on %s (%s)"
            % (it["id"], it["title"], it.get("last_tested_build", "?"), it.get("pass_date", "?"))
        )
    out.append("")

    known = [it for it in items if it.get("status") == "KNOWN_NOT_FIXABLE"]
    if known:
        out.append("## Known and not fixable — expect this to still happen (%d)" % len(known))
        out.append("")
        for it in known:
            out.append("- **%s** %s — %s" % (it["id"], it["title"], " ".join(it.get("notes", "").split())))
        out.append("")

    deferred = [it for it in items if it.get("status") == "DEFERRED"]
    if deferred:
        out.append("## Deferred, not in this build (%d)" % len(deferred))
        out.append("")
        for it in deferred:
            out.append("- **%s** %s — %s" % (it["id"], it["title"], it.get("deferred_reason", "")))
        out.append("")

    text = "\n".join(out).rstrip() + "\n"
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            fh.write(text)
        print("wrote %s (%d steps, %d already passed)" % (args.out, len(steps), len(passed)))
    else:
        sys.stdout.write(text)
    return 0


# ----------------------------------------------------------------------- ingest


def paragraphs(text):
    """Split a reply into blocks: blank lines separate, and an R#/K# line starts one."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    out = []
    for block in re.split(r"\n\s*\n", text):
        cur = []
        for line in block.split("\n"):
            if cur and re.match(r"^\s*(?:[-*\u2022]|\d+[.)])?\s*[RK]\d+\b", line):
                out.append("\n".join(cur))
                cur = [line]
            else:
                cur.append(line)
        if cur:
            out.append("\n".join(cur))
    return [p.strip() for p in out if p.strip()]


def verdicts(paragraph):
    found = set()
    if re.search(r"\bNB\b", paragraph):
        found.add("NB")
    if re.search(r"\bfail(?:ed|s)?\b", paragraph, re.I):
        found.add("FAIL")
    if re.search(r"\bpass(?:ed|es)?\b", paragraph, re.I):
        found.add("PASS")
    return found


def is_recommendation(paragraph):
    """An imperative ask with no R# is a recommendation too — it must not slip through."""
    text = " ".join(paragraph.split())
    if IMPERATIVE.match(text):
        return True
    low = text.lower()
    return bool(re.search(r"\b(needs? to|should|must|please)\b", low)) and len(text.split()) >= 6


def cmd_ingest(args):
    with open(args.reply, encoding="utf-8") as fh:
        reply = fh.read()

    items = load_spine(args.spine)
    by_id = {it["id"]: it for it in items}

    build = args.build
    if not build:
        m = re.search(r"\bv(?:c)?(\d+)\b", reply, re.I)
        build = ("v" + m.group(1)) if m else ""
    date = args.date or datetime.date.today().isoformat()

    unattached = []
    unknown = []
    changes = []
    skipped = []

    for para in paragraphs(reply):
        if para.lstrip().startswith("#"):
            continue
        ids = []
        for found in ID_RE.findall(para):
            if found not in ids:
                ids.append(found)
        v = verdicts(para)

        if not ids:
            if v or is_recommendation(para):
                unattached.append(para)
            continue

        for item_id in ids:
            it = by_id.get(item_id)
            if it is None:
                unknown.append(item_id)
                continue

            # an older reply must not un-pass an item a later build already proved
            if build and build_num(it.get("last_tested_build")) > build_num(build):
                skipped.append(
                    "%s was tested on a later build (%s) — a %s reply cannot downgrade it"
                    % (item_id, it["last_tested_build"], build)
                )
                continue

            before = it.get("status")
            if "FAIL" in v:
                it["status"] = "FIXED_UNPROVEN"
                note = "Fail on %s — still failing" % (build or "an unstated build")
            elif "NB" in v:
                note = "NB on %s" % (build or "an unstated build")
            elif "PASS" in v:
                it["status"] = "PASS"
                it["pass_date"] = date
                note = "Pass on %s" % (build or "an unstated build")
            else:
                note = "mentioned on %s with no verdict" % (build or "an unstated build")

            if build:
                it["last_tested_build"] = build
            it["notes"] = (it.get("notes", "") + " | " + note).lstrip(" |")
            changes.append("%s  %s -> %s  (%s)" % (item_id, before, it["status"], note))

    for line in changes:
        print("CHANGED " + line)
    for line in skipped:
        print("SKIPPED " + line)
    for item_id in unknown:
        print("UNKNOWN %s is not in the spine — add it as a new item" % item_id)
    for para in unattached:
        print("UNATTACHED: " + " ".join(para.split()))

    blocking = len(unattached) + len(unknown)
    if blocking:
        print(
            "%d unattached recommendation(s) — add each as a new R-item before continuing"
            % blocking
        )
        if not args.force:
            print("nothing written to %s" % args.spine)
            return 1
        print("--force: writing anyway, the unattached text above is still unattached")

    if changes:
        save_spine(args.spine, items)
        print("wrote %d change(s) to %s" % (len(changes), args.spine))
    else:
        print("no changes to %s" % args.spine)
    return 0


# -------------------------------------------------------------------- coverage

REPLY_NAME = re.compile(r"(device[-_]results?|owner[-_]retest|device[-_]fixes|owner[-_]reply)", re.I)
NOT_REPLY = re.compile(r"(checklist|draft|email|packet|evidence|test[-_]sheet|backlog)", re.I)
CARRIED = ("OPEN", "FIXED_UNPROVEN")


def cmd_coverage(args):
    """Catch the two ways an owner reply gets lost.

    1. UNREAD      - a reply/results document exists on disk for a build the spine
                     has never been tested against. The v65 and v67 replies both
                     sat unread like this; nothing forced them into the spine.
    2. STALE       - a generated checklist on disk does not carry every open item.
                     Adding R23 to the spine left the v67 checklist silently short.
    """
    items = load_spine(args.spine)
    tested = {}
    for it in items:
        n = build_num(it.get("last_tested_build"))
        if n >= 0:
            tested.setdefault(n, []).append(str(it.get("id")))

    since = args.since
    if since is None:
        since = min(tested) if tested else 0

    replies = []
    for root, _dirs, files in os.walk(args.dir):
        for fn in files:
            if not fn.lower().endswith((".md", ".txt")):
                continue
            if REPLY_NAME.search(fn) and not NOT_REPLY.search(fn):
                replies.append(os.path.join(root, fn))
    replies.sort()

    problems = []
    checked = 0
    for path in replies:
        fn = os.path.basename(path)
        n = build_num(fn)
        if n < since:
            continue
        checked += 1
        if n not in tested:
            problems.append(
                "UNREAD  %s - a reply for build %d exists, but no spine item has "
                "last_tested_build v%d. Ingest it before the next build." % (fn, n, n)
            )

    if args.checklist:
        text = open(args.checklist, encoding="utf-8").read()
        missing = [str(it.get("id")) for it in items
                   if it.get("status") in CARRIED
                   and not re.search(r"\b%s\b" % re.escape(str(it.get("id"))), text)]
        if missing:
            problems.append(
                "STALE   %s does not carry %s - regenerate it from the spine."
                % (os.path.basename(args.checklist), ", ".join(missing))
            )

    print("%d reply document(s) checked since v%d; spine covers build(s) %s"
          % (checked, since, ", ".join("v%d" % n for n in sorted(tested)) or "none"))
    for p in problems:
        print(p)
    print("%d problem(s)" % len(problems))
    return 1 if problems else 0



# ------------------------------------------------------------------------- main


def main(argv=None):
    parser = argparse.ArgumentParser(description="Owner-recommendation tracker")
    parser.add_argument("--spine", default=DEFAULT_SPINE, help="path to owner-recommendations.json")
    sub = parser.add_subparsers(dest="command")

    p_check = sub.add_parser("check", help="release gate: every open item is carried or deferred")
    p_check.add_argument("--notes", help="release notes file that must name each open item")
    p_check.set_defaults(func=cmd_check)

    p_list = sub.add_parser("checklist", help="generate the on-device checklist")
    p_list.add_argument("--build", help="build label, e.g. v68")
    p_list.add_argument("--out", help="write here instead of stdout")
    p_list.set_defaults(func=cmd_checklist)

    p_ingest = sub.add_parser("ingest", help="read an owner reply; refuse unattached prose")
    p_ingest.add_argument("reply", help="the owner's reply as text")
    p_ingest.add_argument("--build", help="build under test (default: first v<N> in the reply)")
    p_ingest.add_argument("--date", help="pass date, YYYY-MM-DD (default: today)")
    p_ingest.add_argument("--force", action="store_true", help="write even with unattached text")
    p_ingest.set_defaults(func=cmd_ingest)

    p_cov = sub.add_parser("coverage", help="gate: no unread reply, no stale checklist")
    p_cov.add_argument("--dir", default=os.path.dirname(HERE),
                       help="where owner replies live (default: the shared dir)")
    p_cov.add_argument("--since", type=int, help="ignore builds older than this")
    p_cov.add_argument("--checklist", help="a generated checklist that must carry every open item")
    p_cov.set_defaults(func=cmd_coverage)

    args = parser.parse_args(argv)
    if not getattr(args, "command", None):
        parser.print_help()
        return 2
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
