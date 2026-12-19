import Color from "color";
import {
  ButtonItem,
  ColorPickerModal,
  PanelSection,
  PanelSectionRow,
  SliderField,
  ToggleField,
  showModal,
} from "decky-frontend-lib";
import { VFC, useEffect, useState } from "react";
import { appContext } from "../utils/context";
import { Setting } from "../utils/settings";
import { BrightnessBar } from "./brightness_bar";

export const QAMContent: VFC = () => {
  const { settings, serverAPI } = appContext;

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

  const containerRadiusOptions = ["0px", "5px", "10px", "15px", "20px", "30px"];

  useEffect(() => {
    const context = appContext;
    context.setPreviewVisible(true);
    return () => context.setPreviewVisible(false);
  }, []);

  useEffect(() => {
    settings.load(Setting.BarColor).then(setBarColor);
    settings.load(Setting.EmptyBarColor).then(setEmptyBarColor);
    settings.load(Setting.ContainerColor).then(setContainerColor);
    settings.load(Setting.IconColor).then(setIconColor);
    settings.load(Setting.ContainerRadius).then(setContainerRadius);
    settings.load(Setting.ContainerShadow).then(setContainerShadow);
  }, []);

  return (
    <div>
      <PanelSection>
        <PanelSectionRow>
          <ButtonItem
            bottomSeparator="none"
            onClick={async () => {
              serverAPI.routerHook.removeGlobalComponent("BrightnessBar");
              await new Promise((resolve) => setTimeout(resolve, 1000));
              serverAPI.routerHook.addGlobalComponent(
                "BrightnessBar",
                BrightnessBar,
              );
            }}
            layout={"below"}
            description={
              "You can use this button to reload the brightness bar if it is not working correctly."
            }
          >
            Reload
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title="Customization">
        <ColorPickerRow
          title="Bar Color"
          color={barColor}
          onSave={(color) => settings.save(Setting.BarColor, color)}
        />

        <ColorPickerRow
          title="Empty Bar Color"
          color={emptyBarColor}
          onSave={(color) => settings.save(Setting.EmptyBarColor, color)}
        />

        <ColorPickerRow
          title="Container Color"
          color={containerColor}
          onSave={(color) => settings.save(Setting.ContainerColor, color)}
        />

        <ColorPickerRow
          title="Icon Color"
          color={iconColor}
          onSave={(color) => settings.save(Setting.IconColor, color)}
        />

        <PanelSectionRow>
          <SliderField
            bottomSeparator="none"
            label={"Container Radius"}
            min={0}
            max={containerRadiusOptions.length - 1}
            value={containerRadiusOptions.indexOf(containerRadius)}
            onChange={(value) => {
              const newRadius = containerRadiusOptions[value];
              settings.save(Setting.ContainerRadius, newRadius);
              setContainerRadius(newRadius);
            }}
            notchCount={containerRadiusOptions.length}
            notchLabels={containerRadiusOptions.map((option, index) => ({
              notchIndex: index,
              label: option,
              value: index,
            }))}
          />
        </PanelSectionRow>

        <PanelSectionRow>
          <ToggleField
            bottomSeparator="none"
            label={"Container Shadow"}
            checked={containerShadow}
            onChange={(value) => {
              settings.save(Setting.ContainerShadow, value);
              setContainerShadow(value);
            }}
          />
        </PanelSectionRow>

        <PanelSectionRow>
          <ButtonItem
            bottomSeparator="none"
            layout="below"
            onClick={() => {
              settings.resetToDefaults();
              setBarColor(settings.defaults.barColor);
              setEmptyBarColor(settings.defaults.emptyBarColor);
              setContainerColor(settings.defaults.containerColor);
              setIconColor(settings.defaults.iconColor);
              setContainerRadius(settings.defaults.containerRadius);
              setContainerShadow(settings.defaults.containerShadow);
            }}
          >
            Reset to Defaults
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </div>
  );
};

const ColorPickerRow: VFC<{
  title: string;
  color: string;
  onSave: (color: string) => void;
}> = ({ title, color, onSave }) => {
  const hslArray = Color(color).hsl().array();

  return (
    <PanelSectionRow>
      <ButtonItem
        bottomSeparator="none"
        onClick={() =>
          showModal(
            <ColorPickerModal
              onConfirm={(HSLString) => {
                onSave(Color(HSLString).hexa());
              }}
              defaultH={hslArray[0]}
              defaultS={hslArray[1]}
              defaultL={hslArray[2]}
              defaultA={hslArray[3] ?? 1}
              title={title}
              closeModal={() => {}}
            />,
          )
        }
        layout={"below"}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <span>{title}</span>
          <div
            style={{
              marginLeft: "auto",
              width: "20px",
              height: "20px",
              backgroundColor: color,
              border: "2px solid #000",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          />
        </div>
      </ButtonItem>
    </PanelSectionRow>
  );
};
