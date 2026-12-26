# Project Rules for AI Agents

## Maintain `docs/DECISIONS.md`

- After every major change (new feature, architecture shift, dependency swap, data pipeline change, security fix, or rework/fix of an older decision), update `docs/DECISIONS.md` **without waiting for the user to ask**.
- Write in **everyday English**. Keep every entry **under 120 words**. Combine small decisions that got replaced within a day or so.
- Use this format for every entry:
  - **What we did:** plain summary
  - **Why:** reason labeled **"Discussed at the time"**, **"Added later by AI"**, or **"Unknown / not recorded"**
  - **Other option:** rejected choice, also labeled **"Discussed at the time"** or **"Added later by AI"**
  - **What broke:** problems, fixes, and anything still unfinished
  - **Lesson:** one idea in 1–2 short lines (explain any technical word the first time), plus one self-test question
  - **Details:** one line with date, source chat (or commit hash), status, file names, versions, and error codes
- Put short answers to all self-test questions in the **"Self-test answers"** section at the end of `docs/DECISIONS.md`.
- Never claim something works or is fixed unless you checked it. Otherwise write **"Not verified"**.
- If a decision changes, keep the old entry, mark it **"Replaced"**, and link to the new entry.
- Update **"How the project works"**, **"Open items"**, and the **Batch progress** table when they change.

## Public Repository Security

- This repository is **PUBLIC**.
- Never write API keys, passwords, tokens, database URLs/project IDs, private URLs, or personal data into `docs/DECISIONS.md`, `AGENTS.md`, or any tracked file — not even old or deleted ones. Describe incidents generically (for example: "an API key was exposed and replaced").
- Do **not** mention local chat logs holding old keys inside public `docs/DECISIONS.md`. Put that and any other unfixed security problem in `private/SECURITY_NOTES.md` (confirm `private/` is git-ignored with `git check-ignore -v private/` first) and tell the user right away.
- **Never commit or push `docs/DECISIONS.md` (or `AGENTS.md` / `.gitignore` changes) without asking the user and showing the changes first.** Never let them slip in through `git add .`.
