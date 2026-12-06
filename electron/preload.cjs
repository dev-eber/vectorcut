const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("vectorcut", {
  exportHpgl: () => ipcRenderer.invoke("vectorcut:exportHpgl"),
  hpglWithoutMarks: () => ipcRenderer.invoke("vectorcut:hpglWithoutMarks"),
  hpglSelection: (rect) => ipcRenderer.invoke("vectorcut:hpglSelection", rect),
  jobHpgl: (options) => ipcRenderer.invoke("vectorcut:jobHpgl", options),
  sendJob: (data) => ipcRenderer.invoke("vectorcut:sendJob", data),
  sendTestJob: (options) => ipcRenderer.invoke("vectorcut:sendTestJob", options),
  ping: () => ipcRenderer.invoke("vectorcut:ping"),
  readInbox: () => ipcRenderer.invoke("vectorcut:readInbox"),
  readMediaWidth: (options) => ipcRenderer.invoke("vectorcut:readMediaWidth", options),
  plotterJog: (options) => ipcRenderer.invoke("vectorcut:plotterJog", options),
  jogCmd: (line) => ipcRenderer.invoke("vectorcut:jogCmd", line),
  jogStop: () => ipcRenderer.invoke("vectorcut:jogStop"),
  jogProtocol: (protocol) => ipcRenderer.invoke("vectorcut:jogProtocol", protocol),
  setLanguage: (lang) => ipcRenderer.invoke("vectorcut:setLanguage", lang),
  appInfo: () => ipcRenderer.invoke("vectorcut:appInfo"),
  checkUpdates: () => ipcRenderer.invoke("vectorcut:checkUpdates"),
  runUpdate: () => ipcRenderer.invoke("vectorcut:runUpdate"),
  updateState: () => ipcRenderer.invoke("vectorcut:updateState"),
  env: () => ipcRenderer.invoke("vectorcut:env"),
  vectorcraftState: () => ipcRenderer.invoke("vectorcut:vectorcraftState"),
  vectorcraftLaunch: (options) => ipcRenderer.invoke("vectorcut:vectorcraftLaunch", options),
  pluginStatus: () => ipcRenderer.invoke("vectorcut:pluginStatus"),
  installPlugin: () => ipcRenderer.invoke("vectorcut:installPlugin"),
  shortcuts: () => ipcRenderer.invoke("vectorcut:shortcuts"),
  setShortcuts: (bindings) => ipcRenderer.invoke("vectorcut:setShortcuts", bindings),
  drawMarks: (params) => ipcRenderer.invoke("vectorcut:drawMarks", params),
  openMarksWindow: () => ipcRenderer.invoke("vectorcut:openMarksWindow"),
  takeMarksRequest: () => ipcRenderer.invoke("vectorcut:takeMarksRequest"),
  marksContext: () => ipcRenderer.invoke("vectorcut:marksContext"),
  marksPreview: (options) => ipcRenderer.invoke("vectorcut:marksPreview", options),
  selectionInfo: () => ipcRenderer.invoke("vectorcut:selectionInfo"),
  selectionHpgl: () => ipcRenderer.invoke("vectorcut:selectionHpgl"),
  launchMode: () => ipcRenderer.invoke("vectorcut:launchMode"),
  onOpen: (callback) => {
    const listener = () => callback?.();
    ipcRenderer.on("vectorcut:open", listener);
    return () => ipcRenderer.removeListener("vectorcut:open", listener);
  },
  win: {
    minimize: () => ipcRenderer.invoke("window:minimize"),
    maximize: () => ipcRenderer.invoke("window:maximize"),
    close: () => ipcRenderer.invoke("window:close"),
  },
});

