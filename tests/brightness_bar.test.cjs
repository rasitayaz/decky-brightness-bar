const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const vm = require("node:vm");

const bundle = fs.readFileSync("dist/index.js", "utf8");
const flush = () => new Promise((resolve) => setImmediate(resolve));

// Run the same bundle Decky loads, with React state and Steam APIs mocked.
function createHarness() {
  let rendering;
  let brightnessCallback;
  let barComponent;
  const requests = [];
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState(initial) {
      const instance = rendering;
      const index = instance.index++;
      if (!(index in instance.states)) instance.states[index] = initial;
      return [
        instance.states[index],
        (value) => (instance.states[index] = value),
      ];
    },
    useEffect(effect) {
      if (!rendering.mounted) rendering.effects.push(effect);
    },
  };
  function render(instance) {
    rendering = instance;
    instance.index = 0;
    const result = instance.component();
    rendering = undefined;
    if (!instance.mounted) {
      instance.mounted = true;
      instance.cleanups = instance.effects.map((effect) => effect());
    }
    return result;
  }
  function mount(component) {
    const instance = { component, states: [], effects: [], mounted: false };
    render(instance);
    return instance;
  }
  function unmount(instance) {
    instance.cleanups.forEach((cleanup) => cleanup?.());
  }
  const window = {
    SP_REACT: react,
    SteamClient: {
      System: {
        Display: {
          RegisterForBrightnessChanges(callback) {
            brightnessCallback = callback;
            return { unregister: () => (brightnessCallback = undefined) };
          },
        },
      },
    },
  };
  const serverAPI = {
    routerHook: {
      addGlobalComponent: (_, component) => (barComponent = component),
    },
    callPluginMethod(method, args) {
      if (method === "wait_for_shortcut_visibility") {
        return new Promise((resolve) => requests.push({ args, resolve }));
      }
      return Promise.resolve({ success: true, result: args.defaults });
    },
  };
  const DFL = {
    definePlugin: (factory) => factory,
    findModuleChild: () => undefined,
    staticClasses: {},
  };
  const plugin = vm.runInNewContext(bundle, {
    window,
    SP_REACT: react,
    DFL,
    EventTarget,
    Event,
    setTimeout,
  })(serverAPI);
  const bar = mount(barComponent);
  return {
    shown: () => render(bar).props.style.transform === "translateY(0%)",
    percentage: () => render(bar).children[2].children[0].props.style.width,
    changeBrightness: (value) => brightnessCallback({ flBrightness: value }),
    nextVisibility: async (value) => {
      const request = requests.shift();
      assert.ok(request, "a visibility request is pending");
      request.resolve({ success: true, result: value });
      await flush();
    },
    openSettings: () => mount(plugin.content.type),
    closeSettings: unmount,
    dispose: () => unmount(bar),
    pendingRequests: () => requests.length,
  };
}

test("system brightness changes update the value without displaying the bar", async () => {
  const app = createHarness();
  await app.nextVisibility(false);
  app.changeBrightness(0.4);
  assert.equal(app.percentage(), "40%");
  assert.equal(app.shown(), false);
  app.dispose();
  await app.nextVisibility(true);
  assert.equal(app.shown(), false);
  assert.equal(app.pendingRequests(), 0);
});

test("shortcut visibility displays the bar independently of brightness events", async () => {
  const app = createHarness();
  await app.nextVisibility(false);
  await app.nextVisibility(true);
  assert.equal(app.shown(), true);
  app.changeBrightness(0.75);
  assert.equal(app.percentage(), "75%");
  await app.nextVisibility(false);
  assert.equal(app.shown(), false);
  app.changeBrightness(0.3);
  assert.equal(app.shown(), false);
  app.dispose();
  await app.nextVisibility(false);
});

test("settings preview stays visible independently of shortcut visibility", async () => {
  const app = createHarness();
  await app.nextVisibility(false);
  const settings = app.openSettings();
  assert.equal(app.shown(), true);
  await app.nextVisibility(true);
  await app.nextVisibility(false);
  assert.equal(app.shown(), true);
  app.closeSettings(settings);
  assert.equal(app.shown(), false);
  app.dispose();
  await app.nextVisibility(false);
});
