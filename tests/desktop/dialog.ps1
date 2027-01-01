# Windows의 열기/저장 창에 파일 경로를 넣고 확인을 누른다. Path가 비어 있으면 취소한다.
param([int]$ProcessId, [string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$ui = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
function Condition($property, $value) { New-Object System.Windows.Automation.PropertyCondition($property, $value) }
function Find($root, $condition) {
  for ($i = 0; $i -lt 100; $i++) {
    $found = $root.FindFirst($scope::Descendants, $condition)
    if ($found) { return $found }
    Start-Sleep -Milliseconds 100
  }
  throw '창의 요소를 찾지 못했습니다.'
}
$app = $ui::RootElement.FindFirst($scope::Children, (Condition $ui::ProcessIdProperty $ProcessId))
$dialog = Find $app (Condition $ui::ClassNameProperty '#32770')
$button = '2'
if ($Path) {
  $button = '1'
  $isEdit = Condition $ui::ControlTypeProperty ([System.Windows.Automation.ControlType]::Edit)
  # 1001은 저장 창, 1148은 열기 창의 파일 이름 칸
  $isName = New-Object System.Windows.Automation.OrCondition((Condition $ui::AutomationIdProperty '1001'), (Condition $ui::AutomationIdProperty '1148'))
  $edit = Find $dialog (New-Object System.Windows.Automation.AndCondition($isEdit, $isName))
  Write-Output $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
  $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Path)
}
$isButton = Condition $ui::ClassNameProperty 'Button'
$ok = Find $dialog (New-Object System.Windows.Automation.AndCondition($isButton, (Condition $ui::AutomationIdProperty $button)))
$ok.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
