// What the demo's boards hold. Everything here is made up.
// Cards are [text, children]. A board is boxes in rows and columns; the script measures and places them.

const ART = window.__demoArt || "https://raw.githubusercontent.com/AaronJ16/roam-blackboard/main/demo/art/";
const pic = (name) => `![](${ART}${name}.png)`;

export const MUSEUM = {
  title: "The Museum of Lost Sounds", uid: "demomusem",
  cards: {
    idea: ["**Sounds go extinct too**", ["Nobody announces the last one", "> You only notice the quiet afterwards"]],
    feel: ["**What should people feel?**", ["Recognition, before nostalgia", "Then the gap where the sound used to be", "^^Never a lecture^^"]],
    who: ["**Who it's for**", ["Over forty: the memories", "Under twenty: the mystery", "Everyone: the last room"]],
    q1: ["**“I knew who was calling by how long it rang”**", ["Ines, 71 · [[Interviews]]"]],
    q2: ["**“My father was the foghorn”**", ["The keeper's daughter · [[Interviews]]"]],
    q3: ["**“The modem meant my sister had to get off the phone”**", ["Tomas, 44 · [[Interviews]]"]],
    q4: ["**“I didn't know it was gone until you played it”**", ["^^This is the whole museum in one line^^"]],
    typing: ["**The typing pool**", [pic("typing"), "Forty machines, one bell each"]],
    milk: ["**Milk bottles at dawn**", ["Glass on a stone step", "Always before six"]],
    phone: ["**Rotary phone**", ["Nine takes the longest", "Zero takes longer"]],
    modem: ["**Dial-up handshake**", [pic("modem"), "Two machines, shouting politely"]],
    slide: ["**Slide projector**", ["Clunk. Next. Clunk.", "Everyone hums along by slide ten"]],
    train: ["**Night steam train**", ["Heard across the valley, never seen"]],
    foghorn: ["**Harbor foghorn**", [pic("foghorn"), "Switched off on a Tuesday", "Missed by Wednesday"]],
    kettle: ["**Stove-top kettle**", ["Starts as a rumor, ends as an alarm"]],
    r1: ["**A kitchen before anyone is up**", ["Bottles, kettle, one slow clock", "Pale light from the left"]],
    r2a: ["**Forty desks, one typist**", ["Sit down and your desk joins in", "{{[[TODO]]}} Find forty matching chairs"]],
    r2b: ["**The modem booth**", ["One person at a time", "Door closed, volume up"]],
    r3: ["**A hallway and a phone**", ["It rings", "Do you answer?"]],
    r4: ["**Fog, and then the horn**", ["Every nine minutes, through the floor", "See [[Pier walk]]"]],
    r5: ["**An empty room**", ["No sound at all", "^^The most important room in the building^^"]],
    plan: [pic("floorplan")],
    budget: ["**What it costs**", [["{{[[table]]}}", [["Room", ["Thousands"]], ["Speakers", ["48"]], ["Forty desks", ["12"]], ["The horn", ["31"]], ["Silence", ["70"]]]]]],
    todo: ["**Before we open**", ["{{[[DONE]]}} Borrow the foghorn", "{{[[TODO]]}} Soundproof the last room", "{{[[TODO]]}} Record Ines", "{{[[TODO]]}} Test with one school class"]],
    risk: ["**What could go wrong**", ["Rooms 2 and 3 bleed into each other", "People walk straight through the silence"]],
    t1: ["**Start in the dark**", ["No slides, no hello"]],
    t2: ["**Play the modem**", ["Wait for the laugh"]],
    t3: ["**Then play nothing**", ["Ten full seconds"]],
    t4: ["**“What will yours be?”**", ["Lights up. Doors open."]],
    v1: ["**The visitors' book**", ["Write down a sound you miss"]],
    v2: ["**The listening shop**", ["Postcards that play once"]],
    v3: ["**Record your own**", ["We keep it for fifty years"]],
  },
  layout: { row: [
    { col: [
      { row: [
        { id: "s-idea", title: "The idea", color: "yellow", in: { row: [{ col: ["idea", "who"], gap: 60 }, "feel"], gap: 90 } },
        { id: "s-people", title: "What people told us", color: "red", in: { row: [{ col: ["q1", "q3"] }, { col: ["q2", "q4"] }] } },
      ], gap: 230 },
      { id: "s-sounds", title: "Sounds we've found", color: "green", in: { row: [{ col: ["milk", "kettle", "train"] }, { col: ["foghorn", "slide"] }, { col: ["phone", "modem"] }, { col: ["typing"] }], gap: 50 } },
      { id: "s-talk", title: "Opening night talk", color: "gray", wide: 230, in: { row: ["t1", "t2", "t3", "t4"], gap: 64 } },
    ], gap: 170 },
    { col: [
      { id: "s-rooms", title: "The five rooms", color: "blue", top: 92, in: { col: [
        { row: [
          { id: "s-1", title: "1 · Morning", color: "yellow", in: "r1" },
          { id: "s-2", title: "2 · The office", color: "green", in: { row: ["r2a", "r2b"] } },
        ], gap: 110 },
        { row: [
          { id: "s-4", title: "4 · The harbor", color: "red", in: "r4" },
          "plan",
          { id: "s-3", title: "3 · Evening", color: "purple", in: "r3" },
        ], gap: 68 },
        { id: "s-5", title: "5 · Silence", color: "gray", in: "r5" },
      ], gap: 110 } },
      { row: [
        { id: "s-build", title: "Building it", color: "purple", in: { row: ["budget", { col: ["todo", "risk"], gap: 60 }], gap: 70 } },
        { col: ["v1", "v2", "v3"], gap: 125 },
      ], gap: 170 },
    ], gap: 170 },
  ], gap: 230 },
  nudge: { v1: [20, 0], v2: [70, 0], v3: [-25, 0] },
  notes: [
    { id: "n-silence", text: "Is silence an exhibit?\nOr the frame around the others?", at: ["r5", "e"] },
    { id: "n-ines", text: "Ask Ines to record the voice on the line", at: ["r3", "s"] },
  ],
  lines: [
    ["idea", "feel", { arrows: "end" }],
    ["idea", "who", { arrows: "none", shape: "straight" }],
    ["s-idea", "s-people", { arrows: "end", label: "so we asked" }],
    ["q4", "s-sounds", { arrows: "end", label: "and went looking", fromSide: "s" }],
    ["q2", "foghorn", { arrows: "end", dash: true, color: "yellow" }],
    ["foghorn", "r4", { arrows: "end", shape: "jag", color: "yellow", label: "becomes" }],
    ["typing", "r2a", { arrows: "end", shape: "jag", color: "green" }],
    ["modem", "r1", { arrows: "end", color: "blue" }],
    ["s-sounds", "s-talk", { arrows: "end", dash: true, color: "gray" }],
    ["s-1", "s-2", { arrows: "end", shape: "straight" }],
    ["s-2", "s-3", { arrows: "end", shape: "jag" }],
    ["s-3", "s-4", { arrows: "end", shape: "jag", label: "down the ramp" }],
    ["s-4", "s-5", { arrows: "end", shape: "straight", label: "listen" }],
    ["s-rooms", "s-build", { arrows: "both", color: "purple" }],
    ["budget", "todo", { arrows: "both", shape: "straight" }],
    ["risk", "budget", { arrows: "none", dash: true, shape: "jag" }],
    ["t1", "t2", { arrows: "end", shape: "straight" }],
    ["t2", "t3", { arrows: "end", shape: "straight" }],
    ["t3", "t4", { arrows: "end", shape: "straight" }],
    ["r5", "t4", { arrows: "both", dash: true, color: "red", label: "the same ten seconds" }],
  ],
};

export const NOVEL = {
  title: "The Lighthouse Year", uid: "demonovel",
  cards: {
    a1: ["**Mara takes the job**", ["One year, no visitors"]], a2: ["**The log is already full**", ["In her own handwriting"]],
    b1: ["**The supply boat stops coming**", ["Week eleven"]], b2: ["**She answers the radio**", ["> Who is this? This is Mara."]], b3: ["**The second lamp**", ["Lit, on an empty rock"]],
    c1: ["**She writes the first page**", ["The one she found"]], c2: ["**A new keeper arrives**", ["We've met them before"]],
    m: ["**Mara**", ["Wants: quiet", "Needs: someone to interrupt it"]], k: ["**The keeper before**", ["Never seen, always early"]], l: ["**The lamp**", ["Keeps better time than anyone"]],
  },
  layout: { col: [
    { row: [
      { id: "s-a", title: "Autumn", color: "yellow", in: { col: ["a1", "a2"] } },
      { id: "s-b", title: "Winter", color: "blue", in: { row: [{ col: ["b1", "b2"] }, "b3"] } },
      { id: "s-c", title: "Spring", color: "green", in: { col: ["c1", "c2"] } },
    ], gap: 130 },
    { id: "s-m", title: "Who's here", color: "purple", in: { row: ["m", "k", "l"], gap: 60 } },
  ], gap: 150 },
  lines: [["a1", "a2", { arrows: "end" }], ["a2", "b1", { arrows: "end" }], ["b1", "b2", { arrows: "end" }], ["b2", "b3", { arrows: "end" }], ["b3", "c1", { arrows: "end" }], ["c1", "c2", { arrows: "end" }], ["c2", "a1", { shape: "jag", arrows: "end", dash: true, color: "red", label: "and again" }], ["k", "a2", { arrows: "end", dash: true }], ["m", "k", { arrows: "both", shape: "straight", label: "the same person?" }]],
};

export const ARGUMENT = {
  title: "Should the library open at night?", uid: "demonight",
  cards: {
    q: ["**Should the library open at night?**", ["Until 2 a.m., four nights a week"]],
    y1: ["**Shift workers never get to use it**", ["One in five people here"]], y2: ["**It's the last warm room that's free**"], y3: ["**Students already fill the train station**"],
    n1: ["**Who keeps it safe?**", ["Two staff, at least"]], n2: ["**The day hours would shrink**"], n3: ["**The neighbors want quiet**", ["It is a library"]],
    w: ["**Try one winter**", ["Count who comes, and when", "Decide in April"]],
  },
  layout: { col: ["q", { row: [
    { id: "s-y", title: "For", color: "green", in: { row: ["y1", { col: ["y2", "y3"] }] } },
    { id: "s-n", title: "Against", color: "red", in: { row: ["n1", { col: ["n2", "n3"] }] } },
  ], gap: 160 }, { id: "s-w", title: "So", color: "blue", in: "w" }], gap: 160, center: true },
  lines: [["q", "s-y", { shape: "jag", arrows: "end" }], ["q", "s-n", { shape: "jag", arrows: "end" }], ["s-y", "w", { arrows: "end" }], ["s-n", "w", { arrows: "end" }], ["n1", "y2", { arrows: "end", dash: true, label: "but" }]],
};

// Pages that refer to the museum, or to what is on it.
export const PAGES = [
  ["demointrv", "Interviews", ["Ines, 71", "Tomas, 44", "The keeper's daughter"]],
  ["demopierw", "Pier walk", ["The horn used to reach the third bench"]],
  ["demofield", "Field notes", [
    "The old ferry crew still pause at noon, out of habit. [[Pier walk]]",
    "Fog swallows high notes first, so the horn had to be low. [[Pier walk]]",
    "A pinball machine, a dot-matrix printer and a turnstile, all in one basement",
  ]],
];
