using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace LanguageGamesLauncher
{
    internal static class NativeMethods
    {
        public const int JobObjectExtendedLimitInformation = 9;
        public const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetInformationJobObject(
            IntPtr hJob,
            int JobObjectInfoClass,
            ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION lpJobObjectInfo,
            uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool CloseHandle(IntPtr hObject);
    }

    internal sealed class LauncherContext : ApplicationContext
    {
        private const string FallbackProjectDir = @"c:\Users\flowf\Documents\FlowCode\Language Games";
        private const int DefaultPort = 3000;
        private const int MaxPortSearch = 3020;
        private const int TtsPort = 8001;
        private const int StartupTimeoutMs = 30000;
        private const int MaxRecentLines = 30;

        private readonly string _projectDir;
        private readonly string _nodeExePath;
        private readonly string _nextBinPath;
        private readonly string _logPath;
        private readonly string _ttsLogPath;
        private readonly bool _noBrowser;

        private readonly object _syncLock = new object();
        private readonly object _ttsLogLock = new object();
        private readonly Queue<string> _recentLines = new Queue<string>();
        private readonly Control _uiMarshal;

        private NotifyIcon _trayIcon;
        private ToolStripMenuItem _openMenuItem;
        private ToolStripMenuItem _restartMenuItem;
        private ToolStripMenuItem _viewLogMenuItem;
        private ToolStripMenuItem _quitMenuItem;

        private Process _nodeProcess;
        private Process _ttsProcess;
        private IntPtr _jobHandle = IntPtr.Zero;
        private int _port;
        private int _generation;
        private bool _isExiting;

        public LauncherContext(string projectDir, string nodeExePath, string nextBinPath, int initialPort, bool noBrowser)
        {
            _projectDir = projectDir;
            _nodeExePath = nodeExePath;
            _nextBinPath = nextBinPath;
            _logPath = Path.Combine(_projectDir, "launcher.log");
            _ttsLogPath = Path.Combine(_projectDir, "services", "tts_launcher.log");
            _port = initialPort;
            _noBrowser = noBrowser;

            _uiMarshal = new Control();
            IntPtr forceHandle = _uiMarshal.Handle;
            if (forceHandle == IntPtr.Zero)
            {
                // Keep compiler happy without unused-variable warning
            }

            InitializeTrayIcon();
            Application.ApplicationExit += OnApplicationExit;
            StartServer(true);
        }

        private void InitializeTrayIcon()
        {
            Icon appIcon = null;
            try
            {
                appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                appIcon = null;
            }
            if (appIcon == null)
            {
                appIcon = SystemIcons.Application;
            }

            ContextMenuStrip menu = new ContextMenuStrip();

            _openMenuItem = new ToolStripMenuItem("Open Language Games");
            _openMenuItem.Font = new Font(_openMenuItem.Font, FontStyle.Bold);
            _openMenuItem.Click += OnOpenClicked;

            _restartMenuItem = new ToolStripMenuItem("Restart Server");
            _restartMenuItem.Click += OnRestartClicked;

            _viewLogMenuItem = new ToolStripMenuItem("View Log");
            _viewLogMenuItem.Click += OnViewLogClicked;

            _quitMenuItem = new ToolStripMenuItem("Quit");
            _quitMenuItem.Click += OnQuitClicked;

            menu.Items.Add(_openMenuItem);
            menu.Items.Add(_restartMenuItem);
            menu.Items.Add(_viewLogMenuItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(_quitMenuItem);

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = appIcon;
            _trayIcon.Text = string.Format("Language Games (starting on :{0})", _port);
            _trayIcon.ContextMenuStrip = menu;
            _trayIcon.Visible = true;
            _trayIcon.DoubleClick += OnOpenClicked;
        }

        private void OnOpenClicked(object sender, EventArgs e)
        {
            OpenUrl(GetAppUrl());
        }

        private void OnRestartClicked(object sender, EventArgs e)
        {
            RestartServer();
        }

        private void OnViewLogClicked(object sender, EventArgs e)
        {
            try
            {
                if (!File.Exists(_logPath))
                {
                    File.WriteAllText(_logPath, "Log file has not received any output yet." + Environment.NewLine, Encoding.UTF8);
                }
                ProcessStartInfo psi = new ProcessStartInfo(_logPath);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    string.Format("Could not open log file:\n{0}", ex.Message),
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
        }

        private void OnQuitClicked(object sender, EventArgs e)
        {
            ShutdownAndExit();
        }

        private void OnApplicationExit(object sender, EventArgs e)
        {
            CleanupChildProcess();
        }

        private string GetAppUrl()
        {
            return string.Format("http://localhost:{0}", _port);
        }

        private void StartServer(bool openBrowserOnReady)
        {
            int gen;
            lock (_syncLock)
            {
                _generation++;
                gen = _generation;
                _recentLines.Clear();
            }

            try
            {
                File.WriteAllText(_logPath, string.Format("[{0:yyyy-MM-dd HH:mm:ss}] Starting Language Games on port {1}...\r\n", DateTime.Now, _port), Encoding.UTF8);
            }
            catch
            {
                // Ignore log truncation errors
            }

            bool hasProdBuild = File.Exists(Path.Combine(_projectDir, ".next", "BUILD_ID"));
            string mode = hasProdBuild ? "start" : "dev";
            string args = string.Format("\"{0}\" {1} -p {2}", _nextBinPath, mode, _port);

            AppendLogLine(string.Format("[launcher] Node: {0}", _nodeExePath));
            AppendLogLine(string.Format("[launcher] Mode: next {0} -p {1}", mode, _port));

            IntPtr job = CreateKillOnCloseJob();

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = _nodeExePath;
            psi.Arguments = args;
            psi.WorkingDirectory = _projectDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;

            Process proc = new Process();
            proc.StartInfo = psi;
            proc.EnableRaisingEvents = true;
            proc.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev)
            {
                if (ev.Data != null)
                {
                    AppendLogLine(ev.Data);
                }
            };
            proc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev)
            {
                if (ev.Data != null)
                {
                    AppendLogLine("[stderr] " + ev.Data);
                }
            };

            try
            {
                proc.Start();
                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                if (job != IntPtr.Zero)
                {
                    NativeMethods.CloseHandle(job);
                }
                MessageBox.Show(
                    string.Format("Failed to start Node.js server:\n{0}", ex.Message),
                    "Language Games - Launch Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                ShutdownAndExit();
                return;
            }

            if (job != IntPtr.Zero)
            {
                if (!NativeMethods.AssignProcessToJobObject(job, proc.Handle))
                {
                    int err = Marshal.GetLastWin32Error();
                    AppendLogLine(string.Format("[launcher] Warning: AssignProcessToJobObject failed (Win32 error {0})", err));
                }
            }

            lock (_syncLock)
            {
                _nodeProcess = proc;
                _jobHandle = job;
            }

            StartTtsService(job);

            UpdateTrayTooltip(string.Format("Language Games (starting :{0})", _port));

            Thread pollThread = new Thread(delegate()
            {
                PollUntilReady(gen, _port, proc, openBrowserOnReady);
            });
            pollThread.IsBackground = true;
            pollThread.Start();
        }

        private void RestartServer()
        {
            UpdateTrayTooltip("Language Games (restarting...)");
            CleanupChildProcess();

            int nextPort = FindAvailablePort(DefaultPort, MaxPortSearch);
            if (nextPort < 0)
            {
                MessageBox.Show(
                    string.Format("No free port available between {0} and {1}.", DefaultPort, MaxPortSearch),
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }
            _port = nextPort;
            StartServer(false);
        }

        private void PollUntilReady(int gen, int port, Process proc, bool openBrowserOnReady)
        {
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < StartupTimeoutMs)
            {
                lock (_syncLock)
                {
                    if (_isExiting || gen != _generation)
                    {
                        return;
                    }
                }

                if (proc.HasExited)
                {
                    string tail = GetRecentLogText();
                    MarshalToUi(delegate()
                    {
                        lock (_syncLock)
                        {
                            if (_isExiting || gen != _generation)
                            {
                                return;
                            }
                        }
                        MessageBox.Show(
                            string.Format("Language Games server exited unexpectedly (code {0}).\n\nRecent log:\n{1}", proc.ExitCode, tail),
                            "Language Games - Startup Error",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error);
                        ShutdownAndExit();
                    });
                    return;
                }

                if (Program.CheckHealth(port))
                {
                    MarshalToUi(delegate()
                    {
                        lock (_syncLock)
                        {
                            if (_isExiting || gen != _generation)
                            {
                                return;
                            }
                        }
                        string url = string.Format("http://localhost:{0}", port);
                        UpdateTrayTooltip(string.Format("Language Games (localhost:{0})", port));
                        if (_trayIcon != null)
                        {
                            _trayIcon.ShowBalloonTip(
                                3000,
                                "Language Games",
                                string.Format("Running at {0}", url),
                                ToolTipIcon.Info);
                        }
                        if (openBrowserOnReady && !_noBrowser)
                        {
                            OpenUrl(url);
                        }
                    });
                    return;
                }

                Thread.Sleep(250);
            }

            string timeoutTail = GetRecentLogText();
            MarshalToUi(delegate()
            {
                lock (_syncLock)
                {
                    if (_isExiting || gen != _generation)
                    {
                        return;
                    }
                }
                MessageBox.Show(
                    string.Format("Timed out waiting for Language Games server on port {0}.\n\nRecent log:\n{1}", port, timeoutTail),
                    "Language Games - Startup Timeout",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                ShutdownAndExit();
            });
        }

        private void MarshalToUi(MethodInvoker action)
        {
            if (_uiMarshal == null || _uiMarshal.IsDisposed)
            {
                return;
            }
            try
            {
                if (_uiMarshal.InvokeRequired)
                {
                    _uiMarshal.BeginInvoke(action);
                }
                else
                {
                    action();
                }
            }
            catch
            {
                // Ignore if UI is tearing down
            }
        }

        private void UpdateTrayTooltip(string text)
        {
            if (_trayIcon == null)
            {
                return;
            }
            if (text.Length > 63)
            {
                text = text.Substring(0, 63);
            }
            _trayIcon.Text = text;
        }

        private void AppendLogLine(string line)
        {
            lock (_syncLock)
            {
                _recentLines.Enqueue(line);
                while (_recentLines.Count > MaxRecentLines)
                {
                    _recentLines.Dequeue();
                }

                try
                {
                    File.AppendAllText(_logPath, line + Environment.NewLine, Encoding.UTF8);
                }
                catch
                {
                    // Ignore transient file lock errors
                }
            }
        }

        private string GetRecentLogText()
        {
            lock (_syncLock)
            {
                if (_recentLines.Count == 0)
                {
                    return "(no output recorded)";
                }
                StringBuilder sb = new StringBuilder();
                foreach (string line in _recentLines)
                {
                    sb.AppendLine(line);
                }
                return sb.ToString();
            }
        }

        private IntPtr CreateKillOnCloseJob()
        {
            IntPtr job = NativeMethods.CreateJobObject(IntPtr.Zero, null);
            if (job == IntPtr.Zero)
            {
                int err = Marshal.GetLastWin32Error();
                AppendLogLine(string.Format("[launcher] Warning: CreateJobObject failed (Win32 error {0})", err));
                return IntPtr.Zero;
            }

            NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = NativeMethods.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

            uint length = (uint)Marshal.SizeOf(typeof(NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            if (!NativeMethods.SetInformationJobObject(job, NativeMethods.JobObjectExtendedLimitInformation, ref info, length))
            {
                int err = Marshal.GetLastWin32Error();
                AppendLogLine(string.Format("[launcher] Warning: SetInformationJobObject failed (Win32 error {0}, struct size {1})", err, length));
                NativeMethods.CloseHandle(job);
                return IntPtr.Zero;
            }

            return job;
        }

        private void StartTtsService(IntPtr job)
        {
            string servicesDir = Path.Combine(_projectDir, "services");
            string ttsPython = Path.Combine(servicesDir, "venv", "Scripts", "python.exe");
            string ttsScript = Path.Combine(servicesDir, "tts_service.py");

            if (!File.Exists(ttsPython) || !File.Exists(ttsScript))
            {
                AppendLogLine("[launcher] EGTTS venv not found, skipping local TTS");
                return;
            }

            if (Program.CheckTtsHealth(TtsPort))
            {
                AppendLogLine("[launcher] EGTTS already running on port 8001");
                return;
            }

            try
            {
                File.WriteAllText(
                    _ttsLogPath,
                    string.Format("[{0:yyyy-MM-dd HH:mm:ss}] Starting EGTTS service on port {1}...\r\n", DateTime.Now, TtsPort),
                    Encoding.UTF8);
            }
            catch
            {
                // Ignore log truncation errors
            }

            AppendLogLine(string.Format("[launcher] Starting EGTTS: {0}", ttsPython));

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = ttsPython;
            psi.Arguments = "\"tts_service.py\"";
            psi.WorkingDirectory = servicesDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.EnvironmentVariables["PYTHONUTF8"] = "1";
            psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";
            psi.EnvironmentVariables["TTS_PORT"] = TtsPort.ToString();

            Process ttsProc = new Process();
            ttsProc.StartInfo = psi;
            ttsProc.EnableRaisingEvents = true;
            ttsProc.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev)
            {
                if (ev.Data != null)
                {
                    AppendTtsLogLine(ev.Data);
                }
            };
            ttsProc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev)
            {
                if (ev.Data != null)
                {
                    AppendTtsLogLine(ev.Data);
                }
            };

            try
            {
                ttsProc.Start();
                ttsProc.BeginOutputReadLine();
                ttsProc.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                AppendLogLine(string.Format("[launcher] Warning: Failed to start EGTTS: {0}", ex.Message));
                return;
            }

            if (job != IntPtr.Zero)
            {
                if (!NativeMethods.AssignProcessToJobObject(job, ttsProc.Handle))
                {
                    int err = Marshal.GetLastWin32Error();
                    AppendLogLine(string.Format("[launcher] Warning: AssignProcessToJobObject (EGTTS) failed (Win32 error {0})", err));
                }
            }

            lock (_syncLock)
            {
                _ttsProcess = ttsProc;
            }
        }

        private void AppendTtsLogLine(string line)
        {
            lock (_ttsLogLock)
            {
                try
                {
                    File.AppendAllText(_ttsLogPath, line + Environment.NewLine, Encoding.UTF8);
                }
                catch
                {
                    // Ignore transient file lock errors
                }
            }
        }

        private void CleanupChildProcess()
        {
            Process nodeToStop = null;
            Process ttsToStop = null;
            IntPtr jobToClose = IntPtr.Zero;

            lock (_syncLock)
            {
                _generation++;
                nodeToStop = _nodeProcess;
                _nodeProcess = null;
                ttsToStop = _ttsProcess;
                _ttsProcess = null;
                jobToClose = _jobHandle;
                _jobHandle = IntPtr.Zero;
            }

            StopProcessSafely(nodeToStop);
            StopProcessSafely(ttsToStop);

            if (jobToClose != IntPtr.Zero)
            {
                try
                {
                    NativeMethods.CloseHandle(jobToClose);
                }
                catch
                {
                    // Ignore handle close errors
                }
            }
        }

        private static void StopProcessSafely(Process proc)
        {
            if (proc == null)
            {
                return;
            }
            try
            {
                if (!proc.HasExited)
                {
                    proc.Kill();
                    proc.WaitForExit(3000);
                }
            }
            catch
            {
                // Ignore if already exited
            }
            try
            {
                proc.Dispose();
            }
            catch
            {
                // Ignore dispose errors
            }
        }

        private void ShutdownAndExit()
        {
            lock (_syncLock)
            {
                if (_isExiting)
                {
                    return;
                }
                _isExiting = true;
            }

            CleanupChildProcess();

            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
                _trayIcon = null;
            }

            if (_uiMarshal != null && !_uiMarshal.IsDisposed)
            {
                _uiMarshal.Dispose();
            }

            ExitThread();
        }

        public static void OpenUrl(string url)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(url);
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    string.Format("Could not open browser for {0}:\n{1}", url, ex.Message),
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
        }

        public static string ResolveProjectDir()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            if (!string.IsNullOrEmpty(baseDir))
            {
                string trimmed = baseDir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                if (File.Exists(Path.Combine(trimmed, "package.json")))
                {
                    return trimmed;
                }
            }

            if (File.Exists(Path.Combine(FallbackProjectDir, "package.json")))
            {
                return FallbackProjectDir;
            }

            return null;
        }

        public static string ResolveNodeExe()
        {
            string pathEnv = Environment.GetEnvironmentVariable("PATH");
            if (!string.IsNullOrEmpty(pathEnv))
            {
                string[] parts = pathEnv.Split(Path.PathSeparator);
                for (int i = 0; i < parts.Length; i++)
                {
                    string dir = parts[i].Trim().Trim('"');
                    if (string.IsNullOrEmpty(dir))
                    {
                        continue;
                    }
                    try
                    {
                        string candidate = Path.Combine(dir, "node.exe");
                        if (File.Exists(candidate))
                        {
                            return candidate;
                        }
                    }
                    catch
                    {
                        // Ignore malformed PATH entries
                    }
                }
            }

            string[] fallbacks = new string[]
            {
                @"C:\Program Files\nodejs\node.exe",
                @"C:\Program Files (x86)\nodejs\node.exe"
            };
            for (int i = 0; i < fallbacks.Length; i++)
            {
                if (File.Exists(fallbacks[i]))
                {
                    return fallbacks[i];
                }
            }

            return null;
        }

        public static int FindAvailablePort(int startPort, int endPort)
        {
            for (int port = startPort; port <= endPort; port++)
            {
                TcpListener listener = null;
                try
                {
                    listener = new TcpListener(IPAddress.Loopback, port);
                    listener.Start();
                    return port;
                }
                catch
                {
                    // Port is in use
                }
                finally
                {
                    if (listener != null)
                    {
                        try
                        {
                            listener.Stop();
                        }
                        catch
                        {
                            // Ignore
                        }
                    }
                }
            }
            return -1;
        }
    }

    internal static class Program
    {
        public static bool CheckHealth(int port)
        {
            try
            {
                string url = string.Format("http://127.0.0.1:{0}/api/health", port);
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 800;
                req.ReadWriteTimeout = 800;
                req.Proxy = null;

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    if (resp.StatusCode != HttpStatusCode.OK)
                    {
                        return false;
                    }
                    using (Stream stream = resp.GetResponseStream())
                    {
                        if (stream == null)
                        {
                            return false;
                        }
                        using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                        {
                            string body = reader.ReadToEnd().Trim();
                            return string.Equals(body, "ok", StringComparison.OrdinalIgnoreCase);
                        }
                    }
                }
            }
            catch
            {
                return false;
            }
        }

        public static bool CheckTtsHealth(int port)
        {
            try
            {
                string url = string.Format("http://127.0.0.1:{0}/health", port);
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 800;
                req.ReadWriteTimeout = 800;
                req.Proxy = null;

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool noBrowser = false;
            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    if (string.Equals(args[i], "--no-browser", StringComparison.OrdinalIgnoreCase))
                    {
                        noBrowser = true;
                    }
                }
            }

            string projectDir = LauncherContext.ResolveProjectDir();
            if (projectDir == null)
            {
                MessageBox.Show(
                    "Could not find the Language Games project directory (package.json not found).",
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            if (CheckHealth(3000))
            {
                if (!noBrowser)
                {
                    LauncherContext.OpenUrl("http://localhost:3000");
                }
                return;
            }

            string nodeExe = LauncherContext.ResolveNodeExe();
            if (nodeExe == null)
            {
                MessageBox.Show(
                    "Node.js (node.exe) was not found in PATH or Program Files.\nPlease install Node.js 18+ and try again.",
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            string nextBin = Path.Combine(projectDir, "node_modules", "next", "dist", "bin", "next");
            if (!File.Exists(nextBin))
            {
                MessageBox.Show(
                    string.Format("Next.js binary not found at:\n{0}\n\nPlease run 'npm install' first.", nextBin),
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            int port = LauncherContext.FindAvailablePort(3000, 3020);
            if (port < 0)
            {
                MessageBox.Show(
                    "No available TCP port found between 3000 and 3020.",
                    "Language Games",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return;
            }

            LauncherContext context = new LauncherContext(projectDir, nodeExe, nextBin, port, noBrowser);
            Application.Run(context);
        }
    }
}
