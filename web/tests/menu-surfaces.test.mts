import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type HTMLElement, Window } from "happy-dom";
import postcss from "postcss";

const styles = postcss.parse([
  "styles/tokens", "styles/base", "styles/layout", "styles/mobile",
  "components/ChatMessageActions", "components/ModelPicker", "components/SideChat",
  "mobile-chat", "mobile-settings", "styles/theme-grokbot",
]
  .map(name => readFileSync(new URL(`../src/${name}.css`, import.meta.url), "utf8")).join("\n"));

// Happy DOM treats comma-separated media queries as AND. Each alternative
// must also apply on its own (e.g. a wide tablet with a coarse pointer).
styles.walkAtRules("media", rule => {
  const [first, ...others] = rule.params.split(",");
  rule.params = first;
  for (const query of others) rule.cloneBefore({ params: query.trim() });
});

function menus(width: number, touch = false) {
  const window = new Window({ width, height: 844 });
  Object.defineProperty(window.navigator, "maxTouchPoints", { value: touch ? 1 : 0 });
  const { document } = window;
  document.head.innerHTML = `<style>${styles}</style>`;
  document.body.innerHTML = `
    <div class="app-menu" role="menu"><button class="app-menu-item" role="menuitem"></button></div>
    <div class="chat-attachment-menu pop-in" role="menu"><label role="menuitem" tabindex="-1"></label></div>
    <div class="chat-message-action-menu" role="menu"><button role="menuitem"></button></div>
    <div class="chat-selection-bar" role="toolbar"><div class="chat-selection-actions"><button></button></div></div>
    <div class="side-chats-popover pop-in"><button class="side-chat-row"></button></div>
    <div class="pop-in" data-popover><button></button></div>
    <div class="pop-in" role="listbox"><div role="option" aria-selected="true"></div></div>
    <div class="bot-modal-backdrop model-picker-backdrop is-anchored">
      <div data-bot-modal class="model-picker pop-in"><button class="model-row"></button><button class="mp-signin"></button></div>
    </div>
    <div class="pop-in" role="menu"><button role="menuitem" data-rule-policy="deny"></button></div>`;
  return window;
}

test("floating menus cover underlying text with the palette's solid elevated surface", () => {
  const window = menus(1440);
  const { document } = window;
  const root = document.documentElement;
  for (const palette of ["grokbot", "midnight", "amoled", "graphite", "t3"]) {
    root.dataset.palette = palette;
    root.dataset.uiStyle = palette === "grokbot" ? "grokbot" : "default";
    for (const dark of [true, false]) {
      root.classList.toggle("dark", dark);
      const elevated = window.getComputedStyle(root).getPropertyValue("--bg-elevated");
      assert.match(elevated, /^#[\da-f]{6}$/i);
      for (const menu of document.querySelectorAll('[role="menu"], [role="listbox"], [data-popover], .chat-selection-bar, .side-chats-popover, .model-picker')) {
        const style = window.getComputedStyle(menu);
        const label = `${palette} ${dark ? "dark" : "light"} ${menu.className}`;
        assert.equal(style.backgroundColor, elevated, label);
        assert.match(style.boxShadow, /\d+px/, label);
      }
    }
  }
});

test("menu rows keep a 44px touch target even with the Grok Bot skin or a wide viewport", () => {
  for (const width of [390, 1280]) {
    const window = menus(width, true);
    const { document } = window;
    for (const skin of ["grokbot", "default"]) {
      document.documentElement.dataset.uiStyle = skin;
      for (const row of document.querySelectorAll('button, label[role="menuitem"]')) {
        const style = window.getComputedStyle(row);
        const height = Math.max(parseFloat(style.minHeight) || 0, parseFloat(style.height) || 0);
        assert.ok(height >= 44, `${skin} ${width}px ${row.parentElement?.className} has a ${height}px row`);
      }
    }
  }
});

test("focused menu rows have a visible inset ring even in scrollable popovers", () => {
  const window = menus(1440);
  for (const row of window.document.querySelectorAll<HTMLElement>('[role="menuitem"], .model-row, .side-chat-row')) {
    row.focus();
    const style = window.getComputedStyle(row);
    assert.equal(style.outlineStyle, "solid", row.outerHTML);
    assert.ok(parseFloat(style.outlineWidth) >= 2, row.outerHTML);
    assert.ok(parseFloat(style.outlineOffset) <= -2, row.outerHTML);
  }
});

test("an anchored model picker uses an opaque scale entrance instead of opacity fade", () => {
  const window = menus(700, true);
  const picker = window.document.querySelector(".model-picker")!;
  const anim = window.getComputedStyle(picker).animation;
  assert.doesNotMatch(anim, /\bpop-in\b/);
  let scaleKeyframesHasOpacity = false;
  styles.walkAtRules("keyframes", rule => {
    if (rule.params === "popover-scale-in") {
      rule.walkDecls("opacity", () => { scaleKeyframesHasOpacity = true; });
    }
  });
  assert.equal(scaleKeyframesHasOpacity, false);
});
