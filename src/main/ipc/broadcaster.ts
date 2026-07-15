import { BrowserWindow } from 'electron';
import type { IpcEventChannel, IpcEvents } from '@shared/ipc';

export type EventBroadcaster = <C extends IpcEventChannel>(
  channel: C,
  payload: IpcEvents[C],
) => void;

/** Sender et typet event til alle åbne vinduer. */
export const broadcast: EventBroadcaster = (channel, payload) => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
};
