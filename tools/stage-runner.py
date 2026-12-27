#!/usr/bin/env python3
"""Implement a SIMS brief with Claude and independently review each revision."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def run(args, cwd, prompt=None, capture=False):
    result = subprocess.run(args, cwd=cwd, input=prompt, text=True,
                            stdout=subprocess.PIPE if capture else None, check=True)
    return result.stdout.strip() if capture else None


def git(cwd, *args):
    return run(["git", *args], cwd, capture=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brief", type=Path, help="File containing scope and acceptance criteria")
    parser.add_argument("--release", choices=["local", "pr", "merge"], default="local")
    parser.add_argument("--rounds", type=int, choices=range(1, 11), default=4)
    opts = parser.parse_args()
    brief = opts.brief.read_text().strip()
    if not brief:
        parser.error("Empty brief")
    repo = Path(git(Path(__file__).resolve().parent, "rev-parse", "--show-toplevel"))
    remote = git(repo, "remote", "get-url", "origin")
    if remote.removesuffix(".git") not in {"git@github.com:reihan2026/sims", "https://github.com/reihan2026/sims"}:
        parser.error("Expected SIMS origin")
    tools = ["claude", "codex", "node"] + ([] if opts.release == "local" else ["gh"])
    for tool in tools:
        if not shutil.which(tool):
            parser.error("Missing executable: " + tool)
    auth = json.loads(run(["claude", "auth", "status"], repo, capture=True))
    if not auth.get("loggedIn"):
        parser.error("Claude Code requires login: claude auth login")
    run(["codex", "login", "status"], repo)
    if opts.release != "local":
        perm = run(["gh", "repo", "view", "reihan2026/sims", "--json", "viewerPermission",
                    "--jq", ".viewerPermission"], repo, capture=True)
        if perm not in {"WRITE", "MAINTAIN", "ADMIN"}:
            parser.error("Publishing requires GitHub write access")
        git(repo, "fetch", "origin", "main")
    base = git(repo, "rev-parse", "main" if opts.release == "local" else "origin/main")
    runs = Path.home() / ".local/state/sims-runner"
    runs.mkdir(parents=True, exist_ok=True, mode=0o700)
    state = Path(tempfile.mkdtemp(prefix="stage-", dir=runs))
    branch = "runner/" + state.name
    work, review = state / "work", state / "review"
    print(f"Run: {state}\nBranch: {branch}\nBase: {base}", flush=True)
    git(repo, "worktree", "add", "-b", branch, str(work), base)
    git(repo, "worktree", "add", "--detach", str(review), base)
    schema = {"type": "object", "additionalProperties": False,
              "properties": {"decision": {"type": "string", "enum": ["pass", "revise"]},
                             "report": {"type": "string"}},
              "required": ["decision", "report"]}
    schema_file = state / "schema.json"
    schema_file.write_text(json.dumps(schema))
    instructions = repo / "AGENTS.md"
    context = instructions.read_text() if instructions.exists() else ""
    feedback = ""
    for n in range(1, opts.rounds + 1):
        prompt = (f"Implement this authorized SIMS brief in this worktree. Read CLAUDE.md.\n{context}\n"
                  "Runner manages commits, publishing and deployment. Only edit source and tests. "
                  "Never include private or production data.\n" + brief + "\nReview feedback:\n" + feedback)
        run(["claude", "-p", "--restricted", "--strict-mcp-config", "--permission-mode", "dontAsk",
             "--tools", "Read,Glob,Grep,Write,Edit", "--allowedTools", "Read,Glob,Grep,Write,Edit"],
            work, prompt)
        git(work, "add", "-A")
        if not git(work, "diff", "--cached", "--name-only"):
            raise ValueError("No changes produced. Inspect the worktree.")
        git(work, "diff", "--cached", "--check")
        git(work, "commit", "-m", f"SIMS: {brief.splitlines()[0][:65]} (round {n})")
        head = git(work, "rev-parse", "HEAD")
        git(review, "checkout", "--detach", head)
        changed = git(review, "diff", "--name-only", "--diff-filter=ACMR", base, head)
        syntax = []
        for path in changed.splitlines():
            if path.endswith(".js"):
                result = subprocess.run(["node", "--check", path], cwd=review, capture_output=True, text=True)
                if result.returncode:
                    syntax.append(result.stderr)
        out = state / f"review-{n}.json"
        review_prompt = (f"Independently review git diff {base} {head} in this checkout. "
                         "Run feasible checks, check the brief and prior feedback. Require revisions for "
                         "blocking defects or unmet criteria including missing rendered UI verification. "
                         "Report specific evidence, tests and limitations. Do not edit or publish.\n"
                         + brief + "\nPrevious round:\n" + feedback)
        run(["codex", "exec", "--sandbox", "read-only", "--output-schema", str(schema_file),
             "-o", str(out), "-"], review, review_prompt)
        verdict = json.loads(out.read_text())
        feedback = verdict["report"] + "\n" + "\n".join(syntax)
        print(f"Review {head}: {feedback}", flush=True)
        if verdict["decision"] != "pass" or syntax:
            continue
        if opts.release != "local":
            git(work, "push", "origin", branch)
            report = state / "pr.md"
            report.write_text(f"Reviewed commit: {head}\n\n{feedback}")
            url = run(["gh", "pr", "create", "--base", "main", "--head", branch, "--title",
                       brief.splitlines()[0][:100], "--body-file", str(report)], work, capture=True)
            print(url, flush=True)
            if opts.release == "merge":
                run(["gh", "pr", "merge", url, "--squash", "--match-head-commit", head], work)
        print(f"Passed: {head} ({opts.release})")
        return
    raise ValueError("Revision limit reached. Branch and reports retained.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
