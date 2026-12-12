using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

// 交付包用的便携启动器：按自身所在目录找 dist\win-unpacked\课业本.exe，
// 因此整个文件夹搬到任意位置、任意电脑都能直接双击启动。
internal static class Program
{
    [STAThread]
    private static void Main()
    {
        string dir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        string exe = Path.Combine(dir, @"dist\win-unpacked\课业本.exe");
        try
        {
            if (!File.Exists(exe))
            {
                MessageBox.Show(
                    "找不到程序文件：\n" + exe + "\n\n请确认整个「课业本-交付包」文件夹已完整解压，且本启动器与 dist 文件夹在同一层。",
                    "课业本", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            Process.Start(new ProcessStartInfo
            {
                FileName = exe,
                WorkingDirectory = Path.GetDirectoryName(exe),
                UseShellExecute = true
            });
        }
        catch (Exception ex)
        {
            MessageBox.Show("启动失败：" + ex.Message, "课业本", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}