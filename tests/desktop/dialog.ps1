# Windows의 열기/저장 창에 파일 경로를 넣고 확인을 누른다. Path가 비어 있으면 취소한다.
param([int]$ProcessId, [string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Win {
  delegate bool Each(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Each each, IntPtr data);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, int message, IntPtr w, StringBuilder l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr window, int message, IntPtr w, string l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, int message, IntPtr w, IntPtr l);
  static bool Is(IntPtr window, string name) {
    var text = new StringBuilder(64);
    GetClassName(window, text, 64);
    return text.ToString() == name && IsWindowVisible(window);
  }
  public static IntPtr Dialog(int process) {
    var found = IntPtr.Zero;
    EnumWindows((window, _) => {
      int owner;
      GetWindowThreadProcessId(window, out owner);
      if (owner == process && Is(window, "#32770")) found = window;
      return found == IntPtr.Zero;
    }, IntPtr.Zero);
    return found;
  }
  // 1001은 저장 창, 1148은 열기 창의 파일 이름 칸
  public static IntPtr NameBox(IntPtr dialog) {
    var found = IntPtr.Zero;
    EnumChildWindows(dialog, (window, _) => {
      int id = GetDlgCtrlID(window);
      if (Is(window, "Edit") && (id == 1001 || id == 1148)) found = window;
      return found == IntPtr.Zero;
    }, IntPtr.Zero);
    return found;
  }
  public static string Get(IntPtr box) {
    var text = new StringBuilder(1024);
    SendMessage(box, 0x000D, (IntPtr)1024, text);
    return text.ToString();
  }
  // 직접 친 것처럼 전체를 선택하고 바꿔야 저장 창이 바뀐 이름을 알아챈다.
  public static void Set(IntPtr box, string text) {
    PostMessage(box, 0x00B1, IntPtr.Zero, (IntPtr)(-1));
    System.Threading.Thread.Sleep(200);
    SendMessage(box, 0x00C2, (IntPtr)1, text);
    System.Threading.Thread.Sleep(200);
  }
  public static void Press(IntPtr dialog, int button) { PostMessage(dialog, 0x0111, (IntPtr)button, IntPtr.Zero); }
}
'@
function Wait($name, $find) {
  for ($i = 0; $i -lt 150; $i++) {
    $found = & $find
    if ($found -ne [IntPtr]::Zero) { return $found }
    Start-Sleep -Milliseconds 100
  }
  throw "$name 을(를) 찾지 못했습니다."
}
$dialog = Wait '열기/저장 창' { [Win]::Dialog($ProcessId) }
$box = Wait '파일 이름 칸' { [Win]::NameBox($dialog) }
Start-Sleep -Milliseconds 500
if ($Path) {
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  Write-Output ([Win]::Get($box))
  [Win]::Set($box, $Path)
  [Win]::Press($dialog, 1)
} else {
  [Win]::Press($dialog, 2)
}
