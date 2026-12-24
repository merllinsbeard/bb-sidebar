# BB Sidebar

A stable thread list for [bb](https://github.com/get-bb/bb). Threads stay where you put them while status, snooze, and settle actions remain close at hand.

![BB Sidebar in light mode](docs/screenshots/sidebar-light.jpeg)

![BB Sidebar in dark mode](docs/screenshots/sidebar-dark.jpeg)

![BB Sidebar empty state](docs/screenshots/sidebar-empty.jpeg)

## Features

- Manual ordering plus Recent activity, Waiting longest, Date created, and Project sort modes
- Subtle project grouping for projects with multiple active threads
- Optional worktree grouping in Project sort: threads that share a worktree get collapsible groups
- Pinned, Active, Inactive, Snoozed, Parked, and Settled shelves
- Full cards, compact working threads, or compact all threads, with options to keep pinned or woken threads full
- Searchable multi-project filtering, remembered per window across reloads
- Optional project colors with per-project color selection. Names stay colored in every mode; show stripes in full and collapsed mode, full mode only, grouped projects only, or not at all
- Automatic project icons with custom overrides
- Expandable child-thread indicators with running and attention states, on shelf rows too
- Live status, branch, pull request, and provider details, plus statuses set by other plugins
- Command palette commands that snooze or unsnooze the thread in view
- A `bb sidebar` command so agents can list, snooze, settle, park, resume, pin, and re-parent threads
- Persistent provider-limit warnings with one-click scheduled Continue after reset and a cancel option
- Workspace port discovery, hover-card details, and optional browser links
- A Clean button in Settled that previews and closes live terminals and verified thread-owned listening ports, while protecting Active and Working threads
- Configurable inactive-thread and automatic cleanup rules
- Native bb navigation, split, archive, and delete flows
- Project submenu on thread cards for settings, rename, local paths, and removal
- Regenerate a thread title with bb's title generation and the AI service selected for thread titles
- Name threads bb left untitled, such as those whose first prompt is shorter than five words, with up to three background attempts

Park threads while waiting on someone else. Use **Park thread** in the context menu and **Resume** when ready. Parked threads have no timer and are excluded from automatic cleanup. Opening one leaves it parked; new thread activity brings it back to Active.

Use **Parent** in a thread's context menu to search threads in the same project, choose a parent, or select **None** to remove it. The current parent is checked; the thread itself and its descendants are excluded.

## Automatic thread sections

Enable **Auto-classify thread sections** under Sections. The sidebar checks the project and its history first. For ambiguous threads it runs `codex exec` with `gpt-6-luna` on the BB server. The server needs a signed-in Codex CLI with access to Luna (tested with 0.180.0). The classifier sends the thread title, initial message excerpt, project name, section names and sample titles to Codex. It leaves uncertain matches unassigned.

Preview a decision with `bb sidebar classify --thread ID --dry-run --json`. Omit `--dry-run` to apply it. The BB service selection for commit messages is independent.

## Thread titles

Double-click a title or choose **Rename**. Clear the field and press Tab to insert a suggestion, then edit it before pressing Enter. Esc cancels. A lock marks a protected name. Choose **Allow automatic titles** to let the agent rename it again. The context menu also offers undo and up to 20 recent title changes.

Use the magnifier by the project picker to search words across titles, previous names, the opening text, project, description, suggestions and activity. Hover over a row for details.

Agents in top-level threads can call `set_thread_title` to refine a name once the goal is clear and update activity separately as work progresses. Existing names of unknown origin and manual edits stay protected. A proposed replacement becomes a suggestion.

```sh
bb sidebar title --thread ID --json
bb sidebar title --thread ID --title "Mobile routing" --description "DNS and network profiles" --activity "Checking devices"
bb sidebar title --thread ID --recover
```

Recovery asks bb's configured title service to name an untitled thread. Omit `--thread ID` inside the current thread.

## Install

```sh
bb plugin install git:https://github.com/yusuf8834/bb-sidebar.git
```

Requires bb 0.49.0 or later. Pull request badges and automatic settling read pull request status from bb's bundled GitHub PR Status plugin. While it is disabled, badges are hidden and threads with a workspace are not settled automatically.

Then choose **BB Sidebar** under **Settings > Appearance > Sidebar**.

## Development

```sh
npm install
npm run build
bb plugin install path:. --yes
```

## Credits

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.
