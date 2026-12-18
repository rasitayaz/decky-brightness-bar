import { ServerAPI } from "decky-frontend-lib";
import { Settings } from "./settings";

export let appContext: AppContext;

export class AppContext {
  readonly serverAPI: ServerAPI;
  readonly settings: Settings;
  readonly previewEvents = new EventTarget();
  previewVisible = false;

  constructor(serverAPI: ServerAPI) {
    this.serverAPI = serverAPI;
    this.settings = new Settings(serverAPI);
  }

  setPreviewVisible(visible: boolean) {
    this.previewVisible = visible;
    this.previewEvents.dispatchEvent(new Event("change"));
  }

  static init(serverAPI: ServerAPI) {
    appContext = new AppContext(serverAPI);
  }
}
