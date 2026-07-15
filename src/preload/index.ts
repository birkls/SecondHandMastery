import { contextBridge, ipcRenderer } from 'electron';
import type { IpcChannel, IpcEventChannel, IpcEvents, IpcSchema } from '@shared/ipc';

/**
 * Eneste bro mellem renderer og main. Renderer har ingen Node-adgang;
 * al kommunikation går gennem dette typede API på window.api.
 */
const api = {
  invoke<C extends IpcChannel>(channel: C, ...args: IpcSchema[C]['args']): Promise<IpcSchema[C]['result']> {
    return ipcRenderer.invoke(channel, ...args);
  },
  on<C extends IpcEventChannel>(channel: C, listener: (payload: IpcEvents[C]) => void): () => void {
    const handler = (_event: Electron.IpcRendererEvent, payload: IpcEvents[C]): void => listener(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
