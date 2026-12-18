import * as DFL from "decky-frontend-lib";
import { VFC, useEffect, useState } from "react";
import { appContext } from "../utils/context";
import { Setting } from "../utils/settings";
import { BrightnessIcon } from "./brightness_icon";

enum UIComposition {
  Hidden = 0,
  Notification = 1,
  Overlay = 2,
  Opaque = 3,
  OverlayKeyboard = 4,
}

type UseUIComposition = (
  composition: UIComposition,
  name: string,
) => {
  releaseComposition: () => void;
};

function isUICompositionHook(value: unknown): value is UseUIComposition {
  if (typeof value !== "function") return false;
  const source = Function.prototype.toString.call(value);
  return (
    source.includes("AddMinimumCompositionStateRequest") &&
    source.includes("ChangeMinimumCompositionStateRequest") &&
    source.includes("RemoveMinimumCompositionStateRequest") &&
    !source.includes("m_mapCompositionStateRequests")
  );
}

// Decky 4 exposes unexported Steam module variables through findVar.
const { findVar } = DFL as typeof DFL & {
  findVar?: (
    filter: typeof isUICompositionHook,
  ) => UseUIComposition | undefined;
};

const useUIComposition: UseUIComposition | undefined =
  findVar?.(isUICompositionHook) ??
  DFL.findModuleChild((module) => {
    if (!module || typeof module !== "object") return undefined;
    return Object.values(module).find(isUICompositionHook);
  });

const UICompositionProxy: VFC = useUIComposition
  ? () => {
      useUIComposition(UIComposition.Notification, "BrightnessBar");
      return null;
    }
  : () => null;

export const BrightnessBar: VFC = () => {
  const { settings } = appContext;

  const [barColor, setBarColor] = useState<string>(settings.defaults.barColor);
  const [emptyBarColor, setEmptyBarColor] = useState<string>(
    settings.defaults.emptyBarColor,
  );
  const [containerColor, setContainerColor] = useState<string>(
    settings.defaults.containerColor,
  );
  const [iconColor, setIconColor] = useState<string>(
    settings.defaults.iconColor,
  );
  const [containerRadius, setContainerRadius] = useState<string>(
    settings.defaults.containerRadius,
  );
  const [containerShadow, setContainerShadow] = useState<boolean>(
    settings.defaults.containerShadow,
  );

  useEffect(() => {
    function loadSettings() {
      settings.load(Setting.BarColor).then(setBarColor);
      settings.load(Setting.EmptyBarColor).then(setEmptyBarColor);
      settings.load(Setting.ContainerColor).then(setContainerColor);
      settings.load(Setting.IconColor).then(setIconColor);
      settings.load(Setting.ContainerRadius).then(setContainerRadius);
      settings.load(Setting.ContainerShadow).then(setContainerShadow);
    }

    loadSettings();
    settings.subscribe("BrightnessBar", loadSettings);

    return () => {
      settings.unsubscribe("BrightnessBar");
    };
  }, []);

  const [brightnessPercentage, setBrightnessPercentage] = useState<
    number | null
  >(null);
  const [visible, setVisible] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(
    appContext.previewVisible,
  );
  const barVisible = visible || previewVisible;

  useEffect(() => {
    const context = appContext;
    const updatePreview = () => setPreviewVisible(context.previewVisible);
    context.previewEvents.addEventListener("change", updatePreview);
    updatePreview();
    return () =>
      context.previewEvents.removeEventListener("change", updatePreview);
  }, []);

  useEffect(() => {
    const brightnessRegistration =
      window.SteamClient.System.Display.RegisterForBrightnessChanges(
        (data: { flBrightness: number }) => {
          setBrightnessPercentage(Math.round(data.flBrightness * 100));
        },
      );

    return () => brightnessRegistration.unregister();
  }, []);

  useEffect(() => {
    const { serverAPI } = appContext;
    let disposed = false;

    async function watchShortcut() {
      let previous: boolean | null = null;
      while (!disposed) {
        try {
          const args: { previous: boolean | null } = { previous };
          const response = await serverAPI.callPluginMethod<
            typeof args,
            boolean
          >("wait_for_shortcut_visibility", args);
          if (disposed) return;
          if (response.success) {
            previous = response.result;
            setVisible(response.result);
            continue;
          }
        } catch {
          if (disposed) return;
        }
        previous = null;
        setVisible(false);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    watchShortcut();
    return () => {
      disposed = true;
    };
  }, []);

  return (
    <div
      id="brightness_bar_container"
      style={{
        marginLeft: 8,
        marginTop: 8,
        width: 236,
        background: containerColor,
        color: iconColor,
        boxShadow:
          barVisible && containerShadow
            ? "0px 0px 10px rgb(0 0 0 / 50%)"
            : "none",
        borderRadius: containerRadius,
        display: "flex",
        flexDirection: "row",
        gap: 12,
        alignItems: "center",
        flexWrap: "nowrap",
        paddingLeft: 16,
        paddingRight: 16,
        paddingTop: 7,
        paddingBottom: 7,
        zIndex: 7001, // volume bar is 7000
        position: "fixed",
        transform: `translateY(${barVisible ? 0 : -150}%)`,
        transition: "transform 0.22s cubic-bezier(0, 0.73, 0.48, 1)",
      }}
    >
      {barVisible && <UICompositionProxy />}
      <BrightnessIcon size={20} />
      <div
        id="brightness_bar"
        style={{
          flexGrow: 1,
          height: 6,
          backgroundColor: emptyBarColor,
          borderRadius: 3,
        }}
      >
        <span
          style={{
            display: "block",
            height: "100%",
            width: `${brightnessPercentage ?? (previewVisible ? 50 : 0)}%`,
            backgroundColor: barColor,
            borderRadius: 3,
          }}
        />
      </div>
    </div>
  );
};
