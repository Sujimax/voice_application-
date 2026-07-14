const { ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voiceAssistant', {
    moveWindow: (deltaX, deltaY) => ipcRenderer.send('move-window', { deltaX, deltaY }),
    startRecording: () => ipcRenderer.send('recording-started'),
    stopRecording: () => ipcRenderer.send('recording-stopped'),
    setUserId: (id) => ipcRenderer.send('set-user-id', id),
    refreshConfig: () => ipcRenderer.send('refresh-config'),
    onAppVisibility: (callback) => ipcRenderer.on('app-visibility', (event, data) => callback(data)),
    onConfigUpdated: (callback) => ipcRenderer.on('config-updated', (event, data) => callback(data))
});
