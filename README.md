# Z.ai GLM Usage Monitor

![Z.ai usage monitor icon](src/icons/zai-logo.svg)

A GNOME Shell panel indicator that shows your **Z.ai (GLM) Coding Plan** usage right in the top bar — a usage ring or bar, a percentage, an optional reset countdown, and a label — plus a dropdown with every quota window (5-hour, weekly, monthly MCP calls), plan tier, credit estimates, a usage activity chart, per-model breakdown, and MCP tool stats. Inspired by [ClaudeCodeUsage](https://github.com/dvdstelt/ClaudeCodeUsage) and the Z.ai VS Code trackers.

It polls Z.ai's monitor API with your own API key. The key is stored in GNOME Keyring and sent only to `https://api.z.ai` for usage queries.

## Features

- **Weekly window in the taskbar by default.** Z.ai plans have a 5-hour credit window *and* a weekly credit window; the panel tracks the weekly one by default, and it is fully configurable.
- **Panel indicator** with a GLM icon, a usage gauge (circular ring, horizontal bar, or none), a percentage with an optional window tag (`Wk` / `5h`), an optional time-until-reset countdown, and a label. Each element toggles independently.
- **Panel window choice** — Weekly, 5-hour, or *Tightest*, which automatically shows whichever window is on pace to run out first.
- **Dropdown** with one meter per credit window (reset time, burn-rate projection, and used / limit credits), plus last-30-day activity stats, a per-model token breakdown, and the monthly MCP tool quota with per-tool counts.
- **Plan tier and pricing.** The header pill shows your plan (`PRO`, `MAX`, …) and a line tells you whether usage is currently billed at full or half credits (peak hours are Mon–Fri 14:00–18:00 Singapore time).
- **Burn-rate projection.** Meters are colored by projected end-of-window usage at the current rate — amber/red before you actually hit the limit, with a plain-language caption.
- **Live countdown.** The "resets in" captions tick down between polls.
- **Remaining or used.** Optionally show *remaining* percentage everywhere.
- **Theme aware.** The ring track follows your panel text color.
- **Configurable** refresh interval, panel elements, label, activity range, and dropdown sections.

## Requirements

- GNOME Shell 48, 49, or 50.
- GNOME Keyring/Secret Service with the Secret 1 typelib (`libsecret`).
- A Z.ai API key (the same Bearer token used for the GLM API).

## Install (development)

```sh
git clone <this-repo>
ln -s "$PWD/<repo>/src" \
  ~/.local/share/gnome-shell/extensions/zai-glm-usage@karbut.github.io
glib-compile-schemas "$PWD/<repo>/src/schemas/"
gnome-extensions enable zai-glm-usage@karbut.github.io
```

On Wayland a newly installed extension only loads after you log out and back in.

## Configuration

Open preferences from the dropdown (gear) or:

```sh
gnome-extensions prefs zai-glm-usage@karbut.github.io
```

- **API key** — paste your Z.ai key. It is protected by GNOME Keyring and sent only to `api.z.ai`.
- **Use `ZAI_API_KEY`** — optional, disabled-by-default fallback. Process environments are less secure than the keyring.
- **Panel window** — which quota window drives the taskbar: Weekly (default), 5-hour, or Tightest automatically.
- **Panel label**, gauge, window tag, percentage, reset countdown, remaining-vs-used.
- **Dropdown sections** — usage activity chart and per-model breakdown, monthly MCP tool usage, activity range (7–30 days).
- **Refresh interval** (30–600 s).

## Data source

Two monitor endpoints on `https://api.z.ai` (unofficial; they may change without notice):

- `GET /api/monitor/usage/quota/limit` returns `data.limits[]`, one entry per window: `{type, unit, number, percentage, currentValue, usage, remaining, nextResetTime, usageDetails}` plus the plan tier in `data.level`. Unit codes observed so far: `3` = hours, `6` = weeks, `5` = months. `TOKENS_LIMIT` / `CREDIT_LIMIT` entries are credit windows (the 5-hour and weekly ones); `TIME_LIMIT` is the monthly MCP tool call quota. Pro and Max accounts only report a `percentage` — absolute credits are omitted — so this extension shows credits *estimated* from the percentage times the published plan allowance (marked with `≈`). Lite accounts report absolute values, which are shown exactly.
- `GET /api/monitor/usage/model-usage?startTime=…&endTime=…` (local time) returns totals, an hourly (≤7 days) or daily (longer) bucketed series, and a per-model breakdown.

## Standalone validator

Test the client without loading the shell. Configure the key once in the extension preferences, then run:

```sh
gjs -m tools/poll.js
```

The validator refuses API keys passed as command-line arguments so they cannot leak through process listings or shell history. The pure quota logic can be checked offline (no network, no key) with:

```sh
gjs -m tools/test-quota.js
```

## Security

- API requests are restricted to `https://api.z.ai` and never follow redirects.
- Response bodies are limited to 1 MiB and must be JSON.
- The extension does not spawn subprocesses, execute downloaded code, access the clipboard, or read arbitrary files.
- Releases prior to 1.1.0 stored the key in GSettings. On first use, 1.1.0 migrates that value to GNOME Keyring and removes the plaintext setting only after a successful keyring write.

## License

GPL-2.0-or-later. Unofficial community project; not affiliated with Z.ai.
