/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface LaunchFileHandle {
  getFile: () => Promise<File>;
}

interface LaunchParams {
  files: LaunchFileHandle[];
}

interface LaunchQueue {
  setConsumer: (consumer: (launchParams: LaunchParams) => void | Promise<void>) => void;
}

declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;

interface Window {
  launchQueue?: LaunchQueue;
}
