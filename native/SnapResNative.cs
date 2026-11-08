using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

public static class SnapResNative
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DEVMODE
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DISPLAY_DEVICE
    {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceKey;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int ChangeDisplaySettingsExW(string deviceName, ref DEVMODE devMode, IntPtr hwnd, int flags, IntPtr lParam);

    [DllImport("user32.dll")]
    static extern int GetDisplayConfigBufferSizes(uint flags, out uint pathCount, out uint modeCount);

    [DllImport("user32.dll")]
    static extern int QueryDisplayConfig(uint flags, ref uint pathCount, byte[] paths, ref uint modeCount, byte[] modes, IntPtr topology);

    [DllImport("user32.dll")]
    static extern int SetDisplayConfig(uint pathCount, byte[] paths, uint modeCount, byte[] modes, uint flags);

    [DllImport("user32.dll")]
    static extern int DisplayConfigGetDeviceInfo(byte[] packet);

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateDCW(string driver, string device, string output, IntPtr initData);

    [DllImport("gdi32.dll")]
    static extern bool DeleteDC(IntPtr hdc);

    [DllImport("gdi32.dll")]
    static extern bool GetDeviceGammaRamp(IntPtr hdc, ushort[] ramp);

    [DllImport("gdi32.dll")]
    static extern bool SetDeviceGammaRamp(IntPtr hdc, ushort[] ramp);

    [DllImport("nvapi64.dll", EntryPoint = "nvapi_QueryInterface", CallingConvention = CallingConvention.Cdecl)]
    static extern IntPtr NvQuery(uint id);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvInitFn();

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvEnumFn(int index, ref IntPtr handle);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvGetDvcFn(IntPtr handle, int output, ref NvDvc info);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvSetDvcFn(IntPtr handle, int output, int level);

    [StructLayout(LayoutKind.Sequential)]
    struct NvDvc
    {
        public int version;
        public int current;
        public int min;
        public int max;
    }

    const uint NV_INITIALIZE = 0x0150E828;
    const uint NV_ENUM_DISPLAY = 0x9ABDD40D;
    const uint NV_GET_DVC = 0x4085DE45;
    const uint NV_SET_DVC = 0x172409B4;
    const int NV_DVC_VERSION = 0x10010;

    static ushort[] savedRamp;
    static List<int> savedVibrance;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern bool EnumDisplaySettingsW(string deviceName, int modeNum, ref DEVMODE devMode);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern bool EnumDisplayDevicesW(string device, int devNum, ref DISPLAY_DEVICE displayDevice, int flags);

    const int DM_PELSWIDTH = 0x80000;
    const int DM_PELSHEIGHT = 0x100000;
    const int DM_DISPLAYFREQUENCY = 0x400000;
    const int DM_DISPLAYFIXEDOUTPUT = 0x20000000;
    const int DMDFO_STRETCH = 1;
    const uint QDC_ONLY_ACTIVE_PATHS = 0x2;
    const uint SDC_USE_SUPPLIED_DISPLAY_CONFIG = 0x20;
    const uint SDC_APPLY = 0x80;
    const uint SDC_ALLOW_CHANGES = 0x400;
    const int SCALING_STRETCHED = 3;
    const int PATH_SIZE = 72;
    const int MODE_SIZE = 64;
    const int PATH_SCALING_OFFSET = 44;
    const int ERROR_INSUFFICIENT_BUFFER = 122;
    const int ENUM_CURRENT_SETTINGS = -1;
    const int DISPLAY_DEVICE_ATTACHED = 0x1;
    const int DISPLAY_DEVICE_PRIMARY = 0x4;
    const int EDD_GET_DEVICE_INTERFACE_NAME = 0x1;
    const int DISP_CHANGE_BADMODE = -2;

    static DEVMODE NewMode()
    {
        DEVMODE dm = new DEVMODE();
        dm.dmDeviceName = new string(' ', 0);
        dm.dmFormName = new string(' ', 0);
        dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        return dm;
    }

    static string PrimaryDeviceName()
    {
        string fallback = null;
        for (int i = 0; i < 32; i++)
        {
            DISPLAY_DEVICE dd = new DISPLAY_DEVICE();
            dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
            if (!EnumDisplayDevicesW(null, i, ref dd, 0)) break;
            if ((dd.StateFlags & DISPLAY_DEVICE_ATTACHED) == 0) continue;
            if ((dd.StateFlags & DISPLAY_DEVICE_PRIMARY) != 0) return dd.DeviceName;
            if (fallback == null) fallback = dd.DeviceName;
        }
        return fallback;
    }

    static string MonitorInstancePath(string deviceName)
    {
        if (deviceName == null) return null;
        DISPLAY_DEVICE mon = new DISPLAY_DEVICE();
        mon.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
        if (!EnumDisplayDevicesW(deviceName, 0, ref mon, EDD_GET_DEVICE_INTERFACE_NAME)) return null;
        string id = mon.DeviceID;
        if (string.IsNullOrEmpty(id)) return null;
        if (id.StartsWith(@"\\?\")) id = id.Substring(4);
        string[] parts = id.Split('#');
        if (parts.Length < 3) return null;
        return parts[0] + "\\" + parts[1] + "\\" + parts[2];
    }

    static List<int[]> ListModes(string deviceName)
    {
        List<int[]> result = new List<int[]>();
        Dictionary<long, bool> seen = new Dictionary<long, bool>();
        DEVMODE dm = NewMode();
        for (int i = 0; i < 4096; i++)
        {
            dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
            if (!EnumDisplaySettingsW(deviceName, i, ref dm)) break;
            long key = ((long)dm.dmPelsWidth << 40) | ((long)dm.dmPelsHeight << 16) | (long)(uint)dm.dmDisplayFrequency;
            if (seen.ContainsKey(key)) continue;
            seen[key] = true;
            result.Add(new int[] { dm.dmPelsWidth, dm.dmPelsHeight, dm.dmDisplayFrequency });
        }
        return result;
    }

    static int[] CurrentMode(string deviceName)
    {
        DEVMODE dm = NewMode();
        if (!EnumDisplaySettingsW(deviceName, ENUM_CURRENT_SETTINGS, ref dm)) return new int[] { 0, 0, 0 };
        return new int[] { dm.dmPelsWidth, dm.dmPelsHeight, dm.dmDisplayFrequency };
    }

    const string EnumRoot = @"SYSTEM\CurrentControlSet\Enum\";

    static byte[] ReadEdid(string instance)
    {
        if (instance == null) return null;
        using (RegistryKey key = Registry.LocalMachine.OpenSubKey(EnumRoot + instance + @"\Device Parameters"))
        {
            if (key == null) return null;
            return key.GetValue("EDID") as byte[];
        }
    }

    static List<byte[]> ReadOverrides(string instance)
    {
        List<byte[]> blocks = new List<byte[]>();
        if (instance == null) return blocks;
        using (RegistryKey key = Registry.LocalMachine.OpenSubKey(EnumRoot + instance + @"\Device Parameters\EDID_OVERRIDE"))
        {
            if (key == null) return blocks;
            for (int i = 0; i < 8; i++)
            {
                byte[] block = key.GetValue(i.ToString()) as byte[];
                if (block == null) break;
                blocks.Add(block);
            }
        }
        return blocks;
    }

    static string Hex(byte[] data)
    {
        if (data == null) return "";
        StringBuilder sb = new StringBuilder(data.Length * 2);
        for (int i = 0; i < data.Length; i++) sb.Append(data[i].ToString("x2"));
        return sb.ToString();
    }

    static string Quote(string value)
    {
        if (value == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (c == '\\' || c == '"') sb.Append('\\').Append(c);
            else if (c < 32) sb.Append(' ');
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }

    public static string ContextJson()
    {
        string device = PrimaryDeviceName();
        string instance = MonitorInstancePath(device);
        int[] current = CurrentMode(device);
        List<int[]> modes = ListModes(device);
        byte[] edid = ReadEdid(instance);
        List<byte[]> overrides = ReadOverrides(instance);

        StringBuilder sb = new StringBuilder();
        sb.Append("{\"device\":").Append(Quote(device));
        sb.Append(",\"monitor\":").Append(Quote(instance));
        sb.Append(",\"current\":[").Append(current[0]).Append(',').Append(current[1]).Append(',').Append(current[2]).Append(']');
        sb.Append(",\"modes\":[");
        for (int i = 0; i < modes.Count; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append(modes[i][0]).Append(',').Append(modes[i][1]).Append(',').Append(modes[i][2]);
        }
        sb.Append("],\"edid\":\"").Append(Hex(edid)).Append("\",\"overrides\":[");
        for (int i = 0; i < overrides.Count; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append('"').Append(Hex(overrides[i])).Append('"');
        }
        sb.Append("]}");
        return sb.ToString();
    }

    public static bool HasMode(int width, int height)
    {
        List<int[]> modes = ListModes(PrimaryDeviceName());
        for (int i = 0; i < modes.Count; i++)
        {
            if (modes[i][0] == width && modes[i][1] == height) return true;
        }
        return false;
    }

    static int PickRefresh(string deviceName, int width, int height, int limitHz)
    {
        int currentHz = limitHz > 0 ? limitHz : CurrentMode(deviceName)[2];
        int below = 0;
        int above = 0;
        List<int[]> modes = ListModes(deviceName);
        for (int i = 0; i < modes.Count; i++)
        {
            if (modes[i][0] != width || modes[i][1] != height) continue;
            int hz = modes[i][2];
            if (hz <= currentHz && hz > below) below = hz;
            if (hz > above) above = hz;
        }
        return below > 0 ? below : above;
    }

    static int SetMode(string deviceName, int width, int height, int hz, bool stretch)
    {
        DEVMODE dm = NewMode();
        dm.dmPelsWidth = width;
        dm.dmPelsHeight = height;
        dm.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT;
        if (stretch)
        {
            dm.dmDisplayFixedOutput = DMDFO_STRETCH;
            dm.dmFields |= DM_DISPLAYFIXEDOUTPUT;
        }
        if (hz > 0)
        {
            dm.dmDisplayFrequency = hz;
            dm.dmFields |= DM_DISPLAYFREQUENCY;
        }
        return ChangeDisplaySettingsExW(deviceName, ref dm, IntPtr.Zero, 0, IntPtr.Zero);
    }

    static bool PathBelongsTo(byte[] paths, int offset, string deviceName)
    {
        byte[] packet = new byte[84];
        BitConverter.GetBytes(1).CopyTo(packet, 0);
        BitConverter.GetBytes(84).CopyTo(packet, 4);
        Buffer.BlockCopy(paths, offset, packet, 8, 8);
        Buffer.BlockCopy(paths, offset + 8, packet, 16, 4);
        if (DisplayConfigGetDeviceInfo(packet) != 0) return false;
        string name = Encoding.Unicode.GetString(packet, 20, 64);
        int end = name.IndexOf('\0');
        if (end >= 0) name = name.Substring(0, end);
        return string.Equals(name, deviceName, StringComparison.OrdinalIgnoreCase);
    }

    static void ForceStretch(string deviceName)
    {
        if (deviceName == null) return;
        for (int attempt = 0; attempt < 3; attempt++)
        {
            uint pathCount;
            uint modeCount;
            if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, out pathCount, out modeCount) != 0) return;
            byte[] paths = new byte[Math.Max(1, (int)pathCount * PATH_SIZE)];
            byte[] modes = new byte[Math.Max(1, (int)modeCount * MODE_SIZE)];
            int rc = QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, ref pathCount, paths, ref modeCount, modes, IntPtr.Zero);
            if (rc == ERROR_INSUFFICIENT_BUFFER) continue;
            if (rc != 0) return;

            bool changed = false;
            for (int i = 0; i < (int)pathCount; i++)
            {
                int offset = i * PATH_SIZE;
                if (!PathBelongsTo(paths, offset, deviceName)) continue;
                if (BitConverter.ToInt32(paths, offset + PATH_SCALING_OFFSET) == SCALING_STRETCHED) continue;
                BitConverter.GetBytes(SCALING_STRETCHED).CopyTo(paths, offset + PATH_SCALING_OFFSET);
                changed = true;
            }
            if (!changed) return;

            SetDisplayConfig(pathCount, paths, modeCount, modes, SDC_APPLY | SDC_USE_SUPPLIED_DISPLAY_CONFIG | SDC_ALLOW_CHANGES);
            return;
        }
    }

    public static int Apply(int width, int height, int limitHz)
    {
        string device = PrimaryDeviceName();
        int hz = PickRefresh(device, width, height, limitHz);
        int[] rates = hz > 0 ? new int[] { hz, 0 } : new int[] { 0 };
        int code = DISP_CHANGE_BADMODE;
        for (int pass = 0; pass < 2 && code != 0; pass++)
        {
            for (int r = 0; r < rates.Length && code != 0; r++)
            {
                code = SetMode(device, width, height, rates[r], pass == 0);
            }
        }
        if (code == 0)
        {
            try
            {
                ForceStretch(device);
            }
            catch (Exception)
            {
            }
        }
        return code;
    }

    static T NvFunction<T>(uint id) where T : class
    {
        IntPtr pointer = NvQuery(id);
        if (pointer == IntPtr.Zero) return null;
        return Marshal.GetDelegateForFunctionPointer(pointer, typeof(T)) as T;
    }

    static List<IntPtr> NvHandles()
    {
        List<IntPtr> handles = new List<IntPtr>();
        NvInitFn init = NvFunction<NvInitFn>(NV_INITIALIZE);
        NvEnumFn enumerate = NvFunction<NvEnumFn>(NV_ENUM_DISPLAY);
        if (init == null || enumerate == null) return handles;
        if (init() != 0) return handles;
        for (int i = 0; i < 16; i++)
        {
            IntPtr handle = IntPtr.Zero;
            if (enumerate(i, ref handle) != 0) break;
            handles.Add(handle);
        }
        return handles;
    }

    static List<int> ReadVibrance()
    {
        List<int> levels = new List<int>();
        NvGetDvcFn get = NvFunction<NvGetDvcFn>(NV_GET_DVC);
        if (get == null) return levels;
        List<IntPtr> handles = NvHandles();
        for (int i = 0; i < handles.Count; i++)
        {
            NvDvc info = new NvDvc();
            info.version = NV_DVC_VERSION;
            levels.Add(get(handles[i], 0, ref info) == 0 ? info.current : -1);
        }
        return levels;
    }

    static void WriteVibrance(List<int> levels)
    {
        if (levels == null || levels.Count == 0) return;
        NvGetDvcFn get = NvFunction<NvGetDvcFn>(NV_GET_DVC);
        NvSetDvcFn set = NvFunction<NvSetDvcFn>(NV_SET_DVC);
        if (get == null || set == null) return;
        List<IntPtr> handles = NvHandles();
        for (int i = 0; i < handles.Count && i < levels.Count; i++)
        {
            if (levels[i] < 0) continue;
            NvDvc info = new NvDvc();
            info.version = NV_DVC_VERSION;
            if (get(handles[i], 0, ref info) == 0 && info.current == levels[i]) continue;
            set(handles[i], 0, levels[i]);
        }
    }

    public static void SaveColor()
    {
        savedRamp = null;
        savedVibrance = null;
        try
        {
            IntPtr dc = CreateDCW("DISPLAY", PrimaryDeviceName(), null, IntPtr.Zero);
            if (dc != IntPtr.Zero)
            {
                ushort[] ramp = new ushort[768];
                if (GetDeviceGammaRamp(dc, ramp)) savedRamp = ramp;
                DeleteDC(dc);
            }
        }
        catch (Exception)
        {
        }
        try
        {
            savedVibrance = ReadVibrance();
        }
        catch (Exception)
        {
        }
    }

    public static void RestoreColor()
    {
        try
        {
            if (savedRamp != null)
            {
                IntPtr dc = CreateDCW("DISPLAY", PrimaryDeviceName(), null, IntPtr.Zero);
                if (dc != IntPtr.Zero)
                {
                    SetDeviceGammaRamp(dc, savedRamp);
                    DeleteDC(dc);
                }
            }
        }
        catch (Exception)
        {
        }
        try
        {
            WriteVibrance(savedVibrance);
        }
        catch (Exception)
        {
        }
    }
}
