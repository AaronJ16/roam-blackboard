// Tries the working extension.js in live Roam with the extension's writes blocked.
//
// Start `node dev-server.mjs`, then paste this file into the console of a signed-in Roam tab, or
// evaluate it there. It gives a promise that resolves once the working copy runs. It:
//   1. closes the installed copy's board, letting it save, and unloads that copy
//   2. drops every data.block.*, data.page.* and file.upload call from then on. They are replaced on
//      Roam's own API object, so a call through a roamAlphaAPI captured earlier is dropped too
//   3. loads the working copy
// Dropped calls are listed in window.__blocked as { call, args }. Reloading the tab undoes all of it
// and brings the installed copy back. If any step fails, the working copy isn't loaded.
//
// NOT blocked: Roam's own editor. Typing in a block, in a card being edited included, and dragging,
// indenting or deleting blocks in Roam itself change the graph for real. Don't edit a card.
//
// A dropped save isn't in Roam when the board reads it back, so after changing a board expect it to
// say that another window changed it, and changes to be gone when it is reopened. Settings, views and
// layout history on this device are real.
(async () => {
  const SERVER = "http://127.0.0.1:8765"; // where dev-server.mjs is listening
  const LAST_LINE = "export default { onload, onunload };";

  // Fetch and compile first, so that a mistake here leaves the installed copy running.
  const res = await fetch(SERVER + "/extension.js", { cache: "no-store" });
  if (!res.ok) throw new Error(`${SERVER}/extension.js answered ${res.status}`);
  const src = (await res.text()).trimEnd();
  if (!src.endsWith("\n" + LAST_LINE)) throw new Error("extension.js must end with: " + LAST_LINE);
  const start = new Function(src.slice(0, -LAST_LINE.length) + "\nreturn { onload, onunload };\n//# sourceURL=workbench-working-copy.js");

  if (window.__workbench) await window.__workbench.closeBoard();
  if (window.__workbenchExt) window.__workbenchExt.onunload();
  if (window.__workbench) throw new Error("Another copy of Blackboard is running that this can't unload. Turn it off in Roam first.");

  const blocked = (window.__blocked = window.__blocked || []);
  const block = (owner, call, key) => {
    if (owner[key].blocked) return; // loaded before in this tab
    const drop = async (...args) => { blocked.push({ call, args }); console.info("[blackboard] blocked", call, ...args); };
    drop.blocked = true;
    try { owner[key] = drop; } catch (e) {}
    if (owner[key] !== drop) try { Object.defineProperty(owner, key, { value: drop, writable: true, configurable: true, enumerable: true }); } catch (e) {}
    if (owner[key] !== drop) throw new Error(`Couldn't block ${call}, so nothing was loaded. Reload the tab.`);
  };
  // Everything found is blocked where it is defined, prototypes included. These must be found.
  const REQUIRED = { "data.block": ["create", "update", "move", "delete"], "data.page": ["create"], file: ["upload"] };
  const find = (path) => path.split(".").reduce((o, key) => o && o[key], window.roamAlphaAPI);
  for (const path of Object.keys(REQUIRED))
    for (let o = find(path); o && o !== Object.prototype && o !== Function.prototype; o = Object.getPrototypeOf(o))
      for (const key of Object.getOwnPropertyNames(o))
        if (key !== "constructor" && typeof o[key] === "function" && (path !== "file" || key === "upload")) block(o, `${path}.${key}`, key);
  // Look again from the top, the way the extension will: Roam may hand out a new object each time.
  for (const [path, keys] of Object.entries(REQUIRED))
    for (const key of keys) {
      const call = find(`${path}.${key}`);
      if (!call || call.blocked !== true) throw new Error(`${path}.${key} isn't blocked, so nothing was loaded. Reload the tab.`);
    }

  window.__workbenchExt = start();
  window.__workbenchExt.onload();
  return "Working copy loaded, writes blocked. See window.__blocked.";
})();
