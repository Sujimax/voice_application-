const { app, BrowserWindow, ipcMain, screen, session, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { exec } = require('child_process');
const speech = require('microsoft-cognitiveservices-speech-sdk');

require('dotenv').config({
    path: app.isPackaged
        ? path.join(process.resourcesPath, '.env')
        : path.join(__dirname, '.env')
});

let mainWindow = null;
let lastForegroundHwnd = null;
let recognizer = null;
let pushStream = null;
let isRecording = false;
let pendingChunks = [];
let allowedApps = [];
let userId = 'demo-user-001';
let appCheckInterval = null;

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';
const CONFIG_POLL_INTERVAL = 5 * 1000;

const AZURE_SPEECH_KEY = process.env.SPEECH_KEY ? process.env.SPEECH_KEY.trim() : "";
const AZURE_SPEECH_REGION = process.env.SPEECH_REGION ? process.env.SPEECH_REGION.trim().toLowerCase().replace(/\s+/g, '') : "";

function fetchConfigFromAPI() {
    if (!userId) {
        console.log('No userId set, skipping config fetch');
        return;
    }

    const url = `${API_BASE_URL}/api/selections/${userId}`;
    console.log('Fetching config from:', url);

    http.get(url, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
            try {
                const parsed = JSON.parse(data);
                allowedApps = parsed.apps || [];
                console.log('Config loaded. Allowed apps:', JSON.stringify(allowedApps));

                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('config-updated', { allowedApps });
                }
            } catch (e) {
                console.error('Failed to parse config:', e.message);
            }
        });
    }).on('error', (e) => {
        console.error('Failed to fetch config:', e.message);
    });
}

const POWERSHELL = 'powershell.exe -NoProfile -ExecutionPolicy Bypass';

function runPowerShell(script, callback) {
    const tmpDir = app.getPath('temp');
    const scriptPath = path.join(tmpDir, `dcfeedback_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.ps1`);
    fs.writeFileSync(scriptPath, script, 'utf8');
    exec(`${POWERSHELL} -File "${scriptPath}"`, { windowsHide: true }, (err, stdout, stderr) => {
        try { fs.unlinkSync(scriptPath); } catch (e) {}
        if (callback) callback(err, stdout, stderr);
    });
}

function getForegroundAppName() {
    return new Promise((resolve) => {
        const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class ProcHelper {
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
$hwnd = [ProcHelper]::GetForegroundWindow()
$procId = [uint32]0
[void][ProcHelper]::GetWindowThreadProcessId($hwnd, [ref]$procId)
$proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
if ($proc) {
    Write-Output $proc.ProcessName
} else {
    Write-Output "unknown"
}
`;
        runPowerShell(script, (err, stdout) => {
            if (err || !stdout) return resolve('unknown');
            const procName = stdout.trim().toLowerCase();
            resolve(procName);
        });
    });
}

function isAppAllowed(appName) {
    if (!allowedApps || allowedApps.length === 0) return true;
    const appMapping = {
        'outlook': ['outlook', 'olk'],
        'teams': ['teams', 'ms-teams'],
        'chrome': ['chrome'],
        'edge': ['msedge', 'edge'],
        'word': ['winword', 'word'],
        'excel': ['excel'],
        'powerbi': ['pbidesktop', 'powerbi'],
        'vscode': ['code', 'vscode'],
        'notepad': ['notepad', 'notepad++']
    };

    for (const allowedApp of allowedApps) {
        const keywords = appMapping[allowedApp] || [allowedApp];
        for (const keyword of keywords) {
            if (appName.includes(keyword)) return true;
        }
    }
    return false;
}

function saveForegroundWindow() {
    const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinHelper {
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
}
"@
$hwnd = [WinHelper]::GetForegroundWindow()
Write-Output $hwnd.ToInt64()
`;
    runPowerShell(script, (err, stdout) => {
        if (!err && stdout) {
            const hwnd = parseInt(stdout.trim(), 10);
            if (hwnd && !isNaN(hwnd) && hwnd > 0) {
                lastForegroundHwnd = hwnd;
            }
        }
    });
}

const pasteQueue = [];
let isPasting = false;

function typeText(text) {
    if (!text || text.trim().length === 0) return;
    pasteQueue.push(text.trim());
    processPasteQueue();
}

function processPasteQueue() {
    if (isPasting || pasteQueue.length === 0) return;

    isPasting = true;
    const text = pasteQueue.shift();

    clipboard.writeText(text);

    const restoreLine = lastForegroundHwnd
        ? `[WinAPI]::SetForegroundWindow([IntPtr]::new(${lastForegroundHwnd})) | Out-Null`
        : '';

    const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinAPI {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, int dwExtraInfo);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    public const byte VK_CONTROL = 0x11;
    public const byte VK_V      = 0x56;
    public const uint KEYEVENTF_KEYUP = 0x0002;

    public static void CtrlV() {
        keybd_event(VK_CONTROL, 0, 0, 0);
        keybd_event(VK_V, 0, 0, 0);
        keybd_event(VK_V, 0, KEYEVENTF_KEYUP, 0);
        keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0);
    }
}
"@

${restoreLine}
Start-Sleep -Milliseconds 200
[WinAPI]::CtrlV()
`;

    runPowerShell(script, (err) => {
        if (err) console.error('Paste error:', err.message.substring(0, 200));
        isPasting = false;
        processPasteQueue();
    });
}

function startRecognition() {
    if (!AZURE_SPEECH_KEY || !AZURE_SPEECH_REGION) {
        console.error('Missing Azure credentials');
        return;
    }

    if (recognizer) {
        console.log("Recognition already active");
        return;
    }

    pushStream = speech.AudioInputStream.createPushStream(
        speech.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
    );

    const speechConfig = speech.SpeechConfig.fromSubscription(AZURE_SPEECH_KEY, AZURE_SPEECH_REGION);
    speechConfig.speechRecognitionLanguage = "en-IN";
    speechConfig.outputFormat = speech.OutputFormat.Detailed;

    const audioConfig = speech.AudioConfig.fromStreamInput(pushStream);
    recognizer = new speech.SpeechRecognizer(speechConfig, audioConfig);

    recognizer.recognizing = (s, e) => {
        if (e.result.reason === speech.ResultReason.RecognizingSpeech && e.result.text) {
            console.log("Hearing:", e.result.text);
        }
    };

    recognizer.recognized = (s, e) => {
        if (e.result.reason === speech.ResultReason.RecognizedSpeech && e.result.text) {
            console.log("Recognized:", e.result.text);
            typeText(e.result.text);
        }
    };

    recognizer.canceled = (s, e) => {
        console.log("Recognition canceled:", e.reason);
        if (e.reason === speech.CancellationReason.Error) {
            console.error("Speech error:", e.errorDetails);
        }
        stopRecognition();
    };

    recognizer.sessionStopped = (s, e) => {
        console.log("Session stopped");
        stopRecognition();
    };

    recognizer.startContinuousRecognitionAsync(
        () => {
            isRecording = true;
            for (const chunk of pendingChunks) {
                pushStream.write(new Uint8Array(chunk));
            }
            pendingChunks = [];
        },
        (err) => {
            console.error("Failed to start recognition:", err);
            recognizer = null;
            if (pushStream) { try { pushStream.close(); } catch (e) {} }
            pushStream = null;
            isRecording = false;
        }
    );
}

function stopRecognition() {
    if (pushStream) {
        try { pushStream.close(); } catch (e) {}
        pushStream = null;
    }

    if (!recognizer) return;

    recognizer.stopContinuousRecognitionAsync(
        () => {
            if (recognizer) {
                recognizer.close();
                recognizer = null;
            }
            isRecording = false;
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('recording-stopped');
            }
        },
        (err) => {
            console.error("Failed to stop recognition:", err);
            recognizer = null;
            isRecording = false;
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('recording-stopped');
            }
        }
    );
}

ipcMain.on('set-user-id', (event, id) => {
    userId = id;
    fetchConfigFromAPI();
});

ipcMain.on('refresh-config', () => {
    fetchConfigFromAPI();
});

ipcMain.on('recording-started', () => {
    saveForegroundWindow();
    startRecognition();
});

ipcMain.on('audio-chunk', (event, arrayBuffer) => {
    if (pushStream && isRecording) {
        pushStream.write(new Uint8Array(arrayBuffer));
    } else {
        pendingChunks.push(arrayBuffer);
    }
});

ipcMain.on('recording-stopped', () => {
    stopRecognition();
});

function createMicWindow() {
    const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;

    mainWindow = new BrowserWindow({
        width: 90,
        height: 120,
        minWidth: 90,
        minHeight: 120,
        x: sw - 110,
        y: sh - 160,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        resizable: false,
        skipTaskbar: true,
        hasShadow: false,
        backgroundColor: '#00000000',
        movable: false,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            backgroundThrottling: false,
            webSecurity: false
        }
    });

    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
    mainWindow.loadFile(path.join(__dirname, 'index.html'));

    mainWindow.on('closed', () => { mainWindow = null; });

    startForegroundMonitor();
}

function startForegroundMonitor() {
    if (appCheckInterval) clearInterval(appCheckInterval);

    appCheckInterval = setInterval(async () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;

        const appName = await getForegroundAppName();

        const skipApps = ['electron', 'voice assistant', 'dcfeedback'];
        if (skipApps.some(skip => appName.includes(skip))) {
            return;
        }

        const allowed = isAppAllowed(appName);
        console.log(`App: ${appName}, allowed: ${allowed}, apps: ${JSON.stringify(allowedApps)}`);
        mainWindow.webContents.send('app-visibility', { visible: allowed, appName });
    }, 1500);
}

ipcMain.on('move-window', (event, { deltaX, deltaY }) => {
    if (mainWindow) {
        const [x, y] = mainWindow.getPosition();
        mainWindow.setPosition(x + deltaX, y + deltaY);
    }
});

ipcMain.on('set-ignore-mouse', (event, ignore) => {
    if (mainWindow) {
        mainWindow.setIgnoreMouseEvents(ignore, { forward: true });
    }
});

app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        return callback(true);
    });

    createMicWindow();
    fetchConfigFromAPI();
    setInterval(fetchConfigFromAPI, CONFIG_POLL_INTERVAL);
});

app.on('window-all-closed', () => {
    stopRecognition();
    if (process.platform !== 'darwin') app.quit();
});
