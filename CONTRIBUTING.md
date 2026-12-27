# Contributing

Blackboard is one plain JavaScript file, `extension.js`, with no dependencies and no build step. Roam Depot ships that file as it is.

## Run it

1. `node dev-server.mjs` serves this folder at `http://127.0.0.1:8765`.
2. In Roam: Settings → Roam Depot → Developer mode, then load this folder, or load that address.
3. After a change, press `ctrl-d ctrl-r` in Roam to reload it.

To run the latest `main` without a copy of your own, load `https://aaronj16.github.io/roam-blackboard/` there instead. Each push to `main` that passes the tests is published to it, within about ten minutes.

Use a test graph. `http://127.0.0.1:8765/test/mock/index.html` also opens a board on made-up data, without Roam.

`test/live/load.js` runs your working copy in a real graph with the extension's writes blocked. Read its first lines before you use it: Roam's own editor isn't blocked.

## Test it

`npm test` needs Node 22.3 or later and installs nothing. Add a test that fails before your change and passes after it.

## Rules the code keeps

- Everything `onload` adds, `onunload` removes.
- The layout format is `v: 1` in the block property `workbench-layout`. The name is from before the first release; changing it would orphan every saved board.
- Never write three backticks in a row in `extension.js`. The `roam/js` build lives inside a Roam code block, and they would end it.
- The last line stays `export default { onload, onunload };`. The tests and the build look for it.

## The roam/js build

`./build-roamjs.sh` writes `roam-js.js`, for running Blackboard from a `{{[[roam/js]]}}` code block. If both copies are on, the first to load runs and the other stays idle.

## Release

1. Add the version to `CHANGELOG.md` and `package.json`, then push.
2. In your fork of [roam-depot](https://github.com/Roam-Research/roam-depot), set `source_commit` in the extension's metadata file to the new commit's full hash.
3. Open a pull request. Roam reviews every update.
