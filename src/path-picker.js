import { execFile } from 'node:child_process'
import { extname, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const types = {
  image: ['图片', 'jpg', 'jpeg', 'png', 'gif', 'webp'],
  video: ['视频', 'mp4', 'webm', 'm4v', 'mov', 'ogv'],
  audio: ['配音', 'mp3'],
  audios: ['配音（可多选，最多 10 段）', 'mp3'],
  directory: ['游戏目录'],
}

function accepts(kind, name) {
  return Object.hasOwn(types, kind) && types[kind].slice(1).includes(extname(name).slice(1).toLowerCase())
}

// Android 系统选择器只给网页临时读权限。让 DSH 原样保存附件，任务仍使用本机文件路径。
export async function storePickedFile(attachments, kind, name, data) {
  if (!name || !accepts(kind, name)) return { ok: false, error: '文件格式不匹配，请重新选择。' }
  if (attachments?.saveFileStream && attachments.fileHostPath) {
    const file = await attachments.saveFileStream({ name, data })
    const path = attachments.fileHostPath(file)
    if (path) return { ok: true, paths: [path] }
  }
  return { ok: false, error: '当前引擎无法保存附件，请手动填写完整路径。' }
}

// 对话框只接收预定义的筛选条件，不把输入框内容或用户路径拼入命令。
const dialogScript = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
$owner = [Windows.Forms.Form]::new()
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
$owner.TopMost = $true
$owner.StartPosition = 'CenterScreen'
try {
  if ($env:NNK_PICK_KIND -eq 'directory') {
    $dialog = [Windows.Forms.FolderBrowserDialog]::new()
    $dialog.Description = '请选择游戏目录'
    $dialog.ShowNewFolderButton = $false
  } else {
    $dialog = [Windows.Forms.OpenFileDialog]::new()
    $dialog.Title = $env:NNK_PICK_TITLE
    $dialog.Filter = $env:NNK_PICK_FILTER
    $dialog.Multiselect = $env:NNK_PICK_KIND -eq 'audios'
    $dialog.RestoreDirectory = $true
  }
  $owner.Show()
  $owner.Activate()
  if ($dialog.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) {
    if ($env:NNK_PICK_KIND -eq 'directory') { [Console]::WriteLine($dialog.SelectedPath) }
    else { foreach ($path in $dialog.FileNames) { [Console]::WriteLine($path) } }
  }
} finally {
  if ($dialog) { $dialog.Dispose() }
  $owner.Dispose()
}
`

async function windowsDialog(kind, signal) {
  if (process.platform !== 'win32') throw new Error('Windows dialog unavailable')
  const [label, ...extensions] = types[kind]
  const filter = extensions.map(ext => '*.' + ext).join(';')
  const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const { stdout } = await run(powershell, ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-Command', dialogScript], {
    windowsHide: true, signal, encoding: 'utf8',
    env: { ...process.env, NNK_PICK_KIND: kind, NNK_PICK_TITLE: '选择' + label, NNK_PICK_FILTER: label + '|' + filter },
  })
  return stdout.split(/\r?\n/).filter(Boolean)
}

export function createPathPicker({ directoryPicker, openDialog = windowsDialog } = {}) {
  let busy = false
  return async function pickPath(kind, signal) {
    if (typeof kind !== 'string' || !Object.hasOwn(types, kind)) return { ok: false, error: '不支持的选择类型。' }
    if (busy) return { ok: false, error: '已有选择窗口打开，请先完成选择。' }
    busy = true
    try {
      const native = kind === 'directory' && directoryPicker?.()
      const paths = native?.kind === 'native' ? [await native.pick(signal)].filter(Boolean) : await openDialog(kind, signal)
      if (signal.aborted) throw signal.reason
      if (kind === 'audios' && paths.length > 10) return { ok: false, error: '一次最多选择 10 段配音，请重新选择。' }
      if (kind !== 'audios' && paths.length > 1) return { ok: false, error: '请只选择一项。' }
      for (const path of paths) {
        if (!isAbsolute(path) || /[\r\n\0]/.test(path)) return { ok: false, error: '未取得完整路径，请重新选择。' }
        if (kind !== 'directory') {
          if (path.length > 500) return { ok: false, error: '素材路径超过 500 个字符，请选择较短的路径。' }
          if (!accepts(kind, path)) return { ok: false, error: '文件格式不匹配，请重新选择。' }
        }
      }
      return { ok: true, paths }
    } catch {
      return { ok: false, error: signal.aborted ? '选择已超时，请重试。' : '无法打开系统选择窗口，请手动填写完整路径。' }
    } finally {
      busy = false
    }
  }
}
