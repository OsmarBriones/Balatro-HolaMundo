# Seed of the web-app profile: dependency audit and secret scanning (practices SEC-07 and SEC-08).
# The design phase adapts it to the chosen package manager and CI, then the project owns it.
name: security
on:
  push:
  pull_request:

jobs:
  dependencies:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      # Fails on high or critical severity; replace with the audit command of the project's package manager.
      - run: npm audit --audit-level=high

  secrets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
