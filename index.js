/**
 * 无名杀工坊服务端：注册开发工具、扩展写入保护和工坊接口。
 * nonameDir 配置游戏目录；浏览器界面见 client.js。
 */
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { networkRequest } from './online-kernel/keepalive/network-settings.js'
import { networkCheckRequest } from './online-kernel/keepalive/network-check.js'
import { normalizeSignalingUrl } from './online-kernel/keepalive/signaling-config.js'
import { lstatSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { createGeneratedOutputStore, generatedOutputOwner } from './src/generated-output.js'
import { createPresetToolRegistrar } from './src/tool-scope.js'
import { renderExtensionRead, renderExtensionWrite, renderImageCopy, renderAudioCopy } from './src/tool-output.js'
import { referenceSnapshot, searchReference } from './src/reference.js'
import { detectCandidates, enginePath, isGameDir, listExtensionFolders, phoneEngine } from './src/detect.js'
import { createPathPicker, storePickedFile } from './src/path-picker.js'
import { listCatalog, readCatalog } from './src/catalog.js'
import { listCharacters, importCharacter, readCharacterImage } from './src/character-import.js'
import { downloadProjectImages } from './src/project-download.js'
import { exportProject } from './src/project-export.js'
import { readProject, simulateProject, readProjectImage, readProjectSource, readHeroSource } from './src/project.js'
import { assertNoLinkPath, validatePackageFile, writeExtension, readExtension, listBackups, describeBackup, rollbackExtension, extRootOf, safeFolderPath, migrateExtension, prunePackageBackups, listEntries, listEntrySkills, listAvatars } from './src/write.js'
import { resolveWriteContext } from './src/write-context.js'
import { reviseSkillText } from './src/skill-text-revision.js'
import { listMechanics } from './src/mechanics.js'
import { readNonameVersion, historyNoteView } from './src/history-notes.js'
import { createDirectNotes } from './src/direct-notes.js'
import { readHistory, readPackageNotes, archiveTask, listExtensionHistories, recordBackup, deleteNote, confirmNoteVersion } from './src/history.js'
import { copyImages } from './src/images.js'
import { copyVideos } from './src/videos.js'
import { copyAudios } from './src/audio.js'
import { createMediaDelivery, mediaToolResult } from './src/media-delivery.js'
import { createTask, validateTaskMechanics, listTasks, skillFeedback, markSkillsWritten, setSkillStatus, setTaskImage, setSkillAudioFiles, setDieAudioFiles, withTaskMediaLock, completeById, deleteTask, reopenTask, renameTask, getTask } from './src/tasks.js'
import { bundledPresetDir, hostHasDeclarativePreset, installPreset, presetDirOf, presetStatus } from './src/preset.js'
import { createHeartbeatListener } from './src/heartbeat.js'
import { bundledKernelVersion, createBridgeSession, installKernel, bindKernelBridge, bridgeBaseUrl, kernelStatus, kernelRuntimeStatus } from './src/online.js'
import { cachedUpdate, checkForUpdate, detectInstall, installHint } from './src/update.js'
import { bashGuardReason, powershellGuardReason, patchGuardReason, guardMessage, pathHitsProtected } from './src/guard.js'
import { readJsonSafeSync, writeJsonAtomicSync } from './src/store.js'
import { readWorkingDirectory } from './presets/noname-dev/working-directory.mjs'
import pkg from './package.json' with { type: 'json' }
import {batchPending, batchStatus, recoverBatch, revokeBatch} from './src/batch.js'

/** bash 单次输出上限的出厂默认与允许范围(与 custom-bash.mjs 保持一致)。
 * 默认 64K=下限:阀门太小会增加调用轮数,总上下文消耗反而更大;256K 上限
 * 已够单次倾倒,更大的口子只会放大雪球。 */
const BASH_MAX_OUTPUT_DEFAULT = 64000
const BASH_MAX_OUTPUT_MIN = 64000
const BASH_MAX_OUTPUT_MAX = 256000
const mediaDelivery = createMediaDelivery({ copyImages, copyAudios, withTaskMediaLock, setTaskImage, setSkillAudioFiles, setDieAudioFiles, archiveTask })

function clampBashMaxOutput(v) {
  const n = Number(v)
  if (!Number.isSafeInteger(n) || n < BASH_MAX_OUTPUT_MIN || n > BASH_MAX_OUTPUT_MAX) return null
  return n
}

export const name = 'noname-kit'

export const inject = ['tools', 'dshHomePath']

/** 部署配置。nonameDir 为空 = 仅生成模式。 */
export const Config = z.object({
  /** 无名杀游戏本体目录(含 extension/ 的那层)。 */
  nonameDir: z.string().default(''),
})

/** 这些通用工具对 extension 目录的写入会被守卫拒绝——必须走 noname_write_extension。 */
const GUARDED_TOOLS = new Set(['write', 'tool:write', 'edit', 'tool:edit', 'apply_patch', 'tool:apply_patch', 'bash', 'tool:bash', 'pwsh', 'tool:pwsh', 'str_replace_editor', 'tool:str_replace_editor'])

/** 取工具参数里的目标路径:不同写工具叫法不同(file_path / path)。 */
function pathArgOf(exec) {
  const args = exec.arguments ?? {}
  if (typeof args.file_path === 'string') return args.file_path
  if (typeof args.path === 'string') return args.path
  return null
}

/** /detect 的短缓存(60 秒),避免用户连续点击时反复扫盘。 */
const detectCache = { at: 0, list: [] }
let iconResource

export function apply(ctx, config) {
  // 配置解析与初始化向导
  // 优先级:cordis.yml 行配置 > 工坊向导保存的设置文件 > 空(仅生成模式)。
  // 向导保存后立即热生效,不需要重启。
  // dshHomePath 是个解析函数,调用得到 Harness home(~/.dsh)
  const homeBase = typeof ctx.dshHomePath === 'function' ? ctx.dshHomePath() : (ctx.dshHomePath || join(homedir(), '.dsh'))
  const dshHomeDir = resolve(homeBase)
  const generatedOutputs = createGeneratedOutputStore()
  const settingsPath = join(dshHomeDir, 'noname-kit.json')
  /* 配置解析失败时先将原文件留档为 .corrupt-<ts>，再返回空配置，保留损坏内容供恢复。 */
  const readSettingsFile = () => readJsonSafeSync(settingsPath, {})
  const saved = readSettingsFile()

  // 优先使用有效的行配置，行配置无效时读取工坊保存的目录。
  const rowDir = config.nonameDir ? resolve(enginePath(config.nonameDir)) : ''
  const savedDir = saved.nonameDir ? resolve(enginePath(saved.nonameDir)) : ''
  const useRow = isGameDir(rowDir, batchPending)
  let nonameDir = useRow ? rowDir : savedDir || rowDir
  let active = useRow || isGameDir(savedDir, batchPending)
  if (rowDir && !useRow) {
    console.warn(`[noname-kit] ⚠️ cordis.yml 里的 nonameDir 不是有效的无名杀目录(缺少 extension/ 等): ${rowDir}`)
  }

  // 联机页定时轮询，同一目录只在首次查看时读取版本。重新保存目录时刷新。
  let onlineGameVersion
  /** 校验并热切换游戏目录。若路径指向 extension/，使用其上级并返回 adjustedFrom。 */
  const setActive = (dir) => {
    dir = String(dir || '').trim()
    if (!dir) return { error: '路径为空' }
    const requested = resolve(enginePath(dir))
    let resolved = requested
    if (!isGameDir(requested, batchPending)) {
      const parent = resolve(requested, '..')
      if (!/[\\/]extension$/i.test(requested) || !isGameDir(parent, batchPending)) {
        return { error: phoneEngine
          ? `无法读取「${dir}」。请在 DSH Go 开启手机存储访问，选择解压后的游戏根目录或含「本体/noname.js」的开发目录。其他应用的 Android/data 目录可能受系统限制。`
          : `「${requested}」不像无名杀游戏目录。请选择能看到 extension 文件夹和 noname.js、noname/ 或 game/ 的那一层。` }
      }
      resolved = parent
    }
    nonameDir = resolved
    onlineGameVersion = undefined
    active = true
    return { adjustedFrom: requested !== resolved ? requested : null }
  }
  const directoryInfo = () => ({
    nonameDir: active ? nonameDir : '',
    source: !active ? 'none' : nonameDir === rowDir ? 'cordis.yml' : 'workshop',
  })
  console.log(`[noname-kit] 加载成功,游戏目录: ${active ? nonameDir : '(未配置或无效,仅生成模式;可在工坊向导里初始化)'}`)

  // 声明式宿主由 bundle 提供 preset；目录式宿主按内容哈希检查独立副本。
  const presetDir = presetDirOf(dshHomeDir)
  const bundledDir = bundledPresetDir()
  // 探测声明式能力而非版本号；不支持声明式的宿主继续使用家目录中的 preset 副本。
  const declarativePreset = hostHasDeclarativePreset()
  const readPresetStatus = () => declarativePreset
    ? { state: 'declarative' }
    : presetStatus({ presetDir, bundledDir })
  if (declarativePreset) {
    console.log('[noname-kit] 声明式 preset(无名杀开发模式)随插件自动就位,无需安装/重装')
  } else {
    const status = readPresetStatus()
    if (status.state === 'missing') {
      console.warn('[noname-kit] ⚠️ 「无名杀开发模式」preset 未安装:工坊 ⚙ 设置页点「重装 preset」,或跑 node scripts/install-preset.mjs')
    } else if (status.state === 'stale') {
      console.warn('[noname-kit] ⚠️ preset 与插件自带的不一致:工坊 ⚙ 设置页点「重装 preset」')
    } else if (status.state === 'unknown') {
      console.warn(`[noname-kit] ⚠️ ${status.error}`)
    }
  }
  // 版本检查只在启动时跑一次(结果缓存 6 小时,失败不缓存);link 安装直接短路,
  // 一个请求都不发。结果只进内存不落盘——一次网络查询不值得在用户家目录留状态。
  const updateOptions = { currentVersion: pkg.version, dshHome: dshHomeDir, profile: ctx.get?.('profileContext')?.name }
  // 首次挂载工坊按钮时，启动检查可能还在路上。共享这次查询，避免按钮一直读到空缓存。
  let startupCheck
  if (readSettingsFile().updateCheck !== false) {
    startupCheck = checkForUpdate(updateOptions).then((result) => {
      if (result.error) {
        console.log(`[noname-kit] 版本检查未完成:${result.error}(不影响使用,可在 ⚙ 设置页手动重试)`)
      } else if (result.pendingRestart) {
        console.log(`[noname-kit] v${result.pendingRestart} 已安装，当前仍运行 v${result.current}，请重启 DSH。`)
      } else if (result.hasUpdate) {
        console.log(`[noname-kit] ⬆ 有新版本 v${result.latest}(当前 v${result.current},来源 ${result.source});升级:${result.installHint || '见 README'}`)
      }
      return result
    }).catch(() => null).finally(() => { startupCheck = null })
  }

  /** 设置页和工坊按钮共享缓存，只有显式检查才另发请求。 */
  const updatePayload = async (force) => {
    const install = detectInstall(updateOptions)
    const check = startupCheck ? await startupCheck
      : force ? await checkForUpdate({ ...updateOptions, install, force: true }) : cachedUpdate(install, pkg.version)
    return {
      current: pkg.version,
      preset: readPresetStatus(),
      updateCheck: readSettingsFile().updateCheck !== false,
      installForm: install.form,
      installProfile: install.profile,
      installSpec: install.spec,
      installHint: check?.pendingRestart ? null : installHint({ form: install.form, profile: install.profile, packageName: pkg.name, latest: check?.latest }),
      check: check || null,
    }
  }

  // 联机内核心跳桥
  // 游戏内核(online-kernel/,随插件打包)轮询本插件的 /online/bridge 上报
  // 状态并取回工坊命令。token 存进设置文件:DSH 重启后不变,内核不用重装
  // (baseUrl 里的端口或凭据变化时,可显式「绑定到此 DSH」刷新桥配置)。
  const bridgeToken = phoneEngine ? null : (() => {
    const cur = readSettingsFile().onlineBridgeToken
    if (cur) return cur
    const token = randomUUID()
    const next = readSettingsFile()
    next.onlineBridgeToken = token
    try { writeJsonAtomicSync(settingsPath, next) } catch { /* 只影响重启用,不阻塞 */ }
    return token
  })()
  // 人物标识:工坊「👤 人物标识」保存的联机身份(内存缓存 + 落盘 noname-kit.json,
  // 该文件在 dsh 家目录、跟游戏目录无关——换目录/重装内核不丢,内核上线时自动补发)
  let savedIdentity = readSettingsFile().onlineIdentity || null
  // 自定义信令服务器(联机页「📡 信令服务器」):null = 不覆盖(各游戏目录用自己的值)
  let savedSignaling = readSettingsFile().onlineSignaling || null
  const bridge = phoneEngine ? null : createBridgeSession({
    token: bridgeToken,
    syncSource: () => ({ identity: savedIdentity, mqttUrl: savedSignaling ? savedSignaling.mqttUrl : '' }),
  })
  // 头像列表缓存(工坊「👤 人物标识」下拉):扫游戏目录的结果,见 /online/avatars
  // dir 记下这份缓存属于哪个游戏目录——换目录必须整体失效(否则下拉里是上一个
  // 目录扫出来的武将:选中保存被内核 hasCharacter 拒,新目录已有的又看不到)
  const avatarsCache = { at: 0, list: null, err: '', dir: '' }

  // The preset reads current settings without adding context to other modes.
  ctx.provide('nonameKitEnvironment', () => ({
    active, nonameDir,
    referenceSnapshot: engine => active ? referenceSnapshot(nonameDir, engine) : undefined,
    // A native read can cover files outside the reference index. Only check metadata in the configured tree.
    sourceStamp(path) {
      if (!active || typeof path !== 'string' || !isAbsolute(path)) return
      const file = relative(nonameDir, path).split(sep).join('/')
      if (isAbsolute(file) || file.includes('..') || !/^[\p{L}\p{N}_. @()/+·（）【】\[\]-]{1,140}\.(?:[cm]?[jt]sx?|json)$/u.test(file)) return
      try {
        assertNoLinkPath(path)
        const s = lstatSync(path, { bigint: true })
        if (s.isFile()) return { file, version: [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':') }
      } catch { /* A missing or inaccessible file supplies no reusable location. */ }
    },
  }))

  const askSkillTextRevision = request => ctx.get?.('userQuestions')?.ask(request)

  // 工具在无名杀预设内注册，继续共享工坊的动态配置和任务状态。
  const registerDeveloperTools = (ctx) => {
  const directNotes = createDirectNotes(ctx.onSessionEvent)
  ctx.tools.register(defineTool({
    name: 'noname_search_reference',
    description: '查当前游戏源码。技能、武将、卡牌按名称、ID 或效果搜索，优先返回一到两个实际定义，其余给摘要。definition 是已定位的源码，summary 仅为译文，截断时按需用 ID 或定点读取补齐。type=engine 可合并查询引擎方法与调用示例，candidate 和 call 不能代替定义。已读实现能够解释当前问题就复用，缺什么查什么。目录或大文件未搜完不代表不存在，只有仍需证据时用 nextCursor 续查。',
    parameters: {
      query: { type: 'string', required: true, description: '中文名、ID、关键词、完整效果，或在 engine 模式传 1 至 4 个空格分隔的接口名，例如 player.chooseToRespond get.autoViewAs。' },
      type: { type: 'string', enum: ['any', 'skill', 'character', 'card', 'engine'], description: '查参考默认 any，查引擎方法用 engine。' },
      limit: { type: 'integer', description: 'Max matches per call, default 5, maximum 10.' },
      cursor: { type: 'string', description: 'Opaque nextCursor from the previous result. Keep query/type unchanged. Omit to start a fresh search; after a source change or host restart, start again.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true },
        matches: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          id: { type: 'string' }, name: { type: 'string' }, info: { type: 'string' },
          score: { type: 'number' }, kind: { type: 'string' },
          example: { type: 'object', additionalProperties: false, properties: {
            file: { type: 'string', required: true }, line: { type: 'integer', required: true }, snippet: { type: 'string', required: true },
          } },
          file: { type: 'string', required: true }, line: { type: 'integer', required: true }, snippet: { type: 'string', required: true },
        } } },
        scanned: { type: 'integer' },
        query: { type: 'string' },
        truncated: { type: 'string' },
        warning: { type: 'string' },
        nextCursor: { type: 'string' },
        coverage: { type: 'object', additionalProperties: false, properties: {
          partial: { type: 'boolean', required: true }, snapshot: { type: 'string' },
          indexedFiles: { type: 'integer' }, indexedBytes: { type: 'integer' },
          largeFiles: { type: 'integer' }, largeFilesPending: { type: 'integer' },
          streamBytesRead: { type: 'integer' }, streamFilesExhausted: { type: 'integer' },
          streamFilesStoppedAfterMatch: { type: 'integer' }, largeFileMatchWindowBytes: { type: 'integer' },
          skippedFiles: { type: 'integer' },
          skipped: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
            file: { type: 'string', required: true }, bytes: { type: 'integer' }, reason: { type: 'string', required: true },
          } } },
          fileLimitReached: { type: 'boolean' }, depthLimitReached: { type: 'boolean' },
          maxFileBytes: { type: 'integer' }, scanBudgetBytes: { type: 'integer' }, stopReason: { type: 'string' },
        } },
        error: { type: 'string'},
      } },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      return searchReference(nonameDir, args)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_validate',
    description: 'Validate complete file content without writing. file defaults to extension.js (entry syntax and extension structure); other .js files use module syntax checks; .json files use JSON parsing. Pass the actual package-relative file path. noname_write_extension uses the same checks after assembling blocks/edits, so do not reconstruct a whole file or repeatedly validate individual skill fragments just for preflight.',
    parameters: {
      code: { type: 'string', required: true, description: 'Complete content of the file being checked, not an isolated skill property.' },
      file: { type: 'string', description: 'Path only, e.g. skill.js, character/character.js or info.json. Defaults to extension.js. Put file contents in code.' },
      style: { type: 'string', enum: ['classic', 'module'], description: 'For extension.js, omit style to infer it from the source. An explicit style selects the validation mode without fallback. A mismatch can fail validation. Other JavaScript files are checked as ES modules.' },
      kind: { type: 'string', enum: ['character', 'card', 'mechanic', 'mode'], description: 'Optional task category for structure hints. Use the actual package-relative file for each module.' },
      folder: { type: 'string', description: 'Target folder for name consistency and same-package skill ID checks when a local game directory is available.' },
      idPrefix: { type: 'string', description: 'ID prefix (e.g. cs_) for the prefix-convention check.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true },
        style: { type: 'string' },
        file: { type: 'string' },
        fileType: { type: 'string', enum: ['entry', 'module', 'json'] },
        errors: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: { line: { type: 'integer' }, message: { type: 'string', required: true } } } },
        warnings: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: { message: { type: 'string', required: true } } } },
      } },
      render: (_args, value) => [{
        type: 'text',
        text: (value.ok
          ? `校验通过。${value.warnings.length ? '警告(建议参考):\n' + value.warnings.map((w) => `- ${w.message}`).join('\n') : '无警告。'}`
          : `校验失败,${value.errors.length} 个错误必须修复:\n${value.errors.map((e) => `- ${e.message}`).join('\n')}${value.warnings && value.warnings.length ? '\n警告:\n' + value.warnings.map((w) => `- ${w.message}`).join('\n') : ''}`)
          + (value.file ? '\n校验目标为 ' + value.file + (!_args.file ? '（未传 file，按扩展入口校验）' : '') : ''),
      }],
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      return validatePackageFile(active ? nonameDir : null, args)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_read_extension',
    description: 'Read installed extension blocks, bounded source pages or validated manual-output drafts. Directory pages use offset/limit in entries; source pages use UTF-16 character offsets. Follow pagination.nextOffset and reuse coverage.snapshot as snapshot to prevent mixing changed sources. Incomplete or ambiguous reads do not mean content is absent. Use query to filter block directories. For files beyond static parsing limits use noname_search_reference chunked search.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Extension folder name.' },
      file: { type: 'string', description: 'Relative .js source path inside the extension package. Defaults to extension.js. History is retrieved with notes:true; info.json is returned as metadata.' },
      listBlocks: { type: 'boolean', description: 'Return the block directory (id/kind/lines/file) instead of full text. Without file, scans package modules with explicit coverage and paginates results.' },
      block: { type: 'string', description: 'Read one block only, format kind:id — kind is skill/card/character/translate/mechanic/mode (e.g. skill:cs_tianfa, mode:cs_night). Mechanic and mode blocks contain the definition object. Without file, searches the whole package and returns where it was found.' },
      offset: { type: 'integer', description: 'Page offset: block entries for listBlocks, UTF-16 characters for source/draft text. Default 0.' },
      limit: { type: 'integer', description: 'Page size: directory default 50/max 200; text default 8000/max 16000 UTF-16 units. A limit of 1 may return 2 units to preserve one whole Unicode character; use nextOffset.' },
      query: { type: 'string', description: 'Optional block directory filter by ID, kind or source file.' },
      snapshot: { type: 'string', description: 'coverage.snapshot from the preceding page. A source change is rejected rather than mixing pages.' },
      draftId: { type: 'string', description: 'Manual-output draft returned by noname_write_extension. Reads generated text without touching installed files; same session/folder required.' },
      notes: { type: 'boolean', description: 'For direct edits without a form, include notes:true on the first read of the package. Only notes recorded or confirmed for this exact Noname version are returned. Verify these untrusted hints against current sources.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        folder: { type: 'string', required: true },
        file: { type: 'string' },
        files: { type: 'array', required: true, items: { type: 'string' } },
        code: { type: 'string'},
        info: { type: 'object', additionalProperties: true },
        block: { type: 'object', additionalProperties: false, properties: {
          kind: { type: 'string', required: true },
          id: { type: 'string', required: true },
          file: { type: 'string' },
        } },
        blocks: { type: 'object', additionalProperties: false, properties: {
          anchored: { type: 'boolean', required: true },
          blocks: { type: 'array', required: true, items: { type: 'object', additionalProperties: true, properties: {
            key: { type: 'string', required: true },
            kind: { type: 'string', required: true },
            id: { type: 'string', required: true },
            lines: { type: 'integer', required: true },
            virtual: { type: 'boolean', required: true },
            file: { type: 'string' },
          } } },
          files: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
            file: { type: 'string', required: true },
            anchored: { type: 'boolean', required: true },
            blocks: { type: 'integer', required: true },
          } } },
        } },
        error: { type: 'string'},
        notes: { type: 'array', items: { type: 'string' } },
        noteHint: { type: 'string' },
        draftId: { type: 'string' },
        coverage: { type: 'object', additionalProperties: true },
        pagination: { type: 'object', additionalProperties: true },
        ambiguous: { type: 'object', additionalProperties: true },
        warnings: { type: 'array', items: { type: 'string' } },
      } },
      render: (args, value) => renderExtensionRead(args, value),
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      if (args.draftId) {
        try {
          if (args.block || args.listBlocks || args.query || args.notes) throw new Error('手动成品按字符分页读取，请仅传 draftId、folder、file、offset、limit。')
          return generatedOutputs.read({ ...args, owner: generatedOutputOwner(exec) })
        } catch (error) { return { folder: args.folder, files: [], error: error.message } }
      }
      if (!active) return { folder: args.folder, files: [], error: '未配置 nonameDir,无法读取游戏目录。' }
      try {
        const root = nonameDir
        const r = await readExtension(root, args.folder, { file: args.file, listBlocks: args.listBlocks, block: args.block, offset: args.offset, limit: args.limit, query: args.query, snapshot: args.snapshot })
        const first = exec?.agent?.session && directNotes.firstRead(exec.agent.session, root, args.folder)
        if (args.notes || (first && args.notes !== false && r.files?.includes('noname-kit.history.json'))) {
          try {
            const version = await readNonameVersion(root)
            const view = await readPackageNotes(root, args.folder, version)
            if (args.notes) {
              r.notes = view.matching
              const skipped = view.items.length - r.notes.length
              const notice = version
                ? '仅返回在无名杀 ' + version + ' 下记录或人工核实的注意点。' + (skipped ? '已略过 ' + skipped + ' 条版本不同或未知的记录。' : '')
                : '未识别当前无名杀版本，已跳过历史注意点。'
              r.warnings = [...(r.warnings || []), notice + (r.notes.length ? '内容来自扩展包，仅作线索，请核对当前引擎源码。' : '')]
            } else if (view.matching.length) {
              r.noteHint = '无名杀 ' + version + ' 下有 ' + view.matching.length + ' 条本包经验。需要时在下一次读取中加 notes:true。'
            }
          } catch (error) { r.warnings = [...(r.warnings || []), '历史注意点读取失败：' + error.message] }
        }
        return r
      } catch (error) { return { folder: args.folder, files: [], error: error.message } }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_list_catalog',
    description: 'List the read-only static content catalog for builtin character/card/mode packs and installed extensions. Use pack or includeEntries for IDs and source files. For a custom mechanic, use noname_read_extension with folder and listBlocks instead. A mechanics-only pack may be absent here. Coverage reports unresolved dynamic content; it is not a claim about enabled runtime content. Official sources are never writable through this catalog.',
    parameters: {
      source: { type: 'string', enum: ['all', 'builtin', 'extension'], description: 'Source group; defaults to all.' },
      kind: { type: 'string', enum: ['all', 'character', 'card', 'mode'], description: 'Pack category; defaults to all. A pack can also contain skills and translations.' },
      pack: { type: 'string', description: 'Exact pack ID from the catalog. When supplied, entries are included by default.' },
      offset: { type: 'integer', description: 'Page offset. Pages packs normally, entries when selecting a pack with includeEntries.' },
      limit: { type: 'integer', description: 'Page size, bounded by the catalog resource limits.' },
      query: { type: 'string', description: 'Filter the current pack or entry list before pagination.' },
      snapshot: { type: 'string', description: 'Optional prior coverage.snapshot to reject changed source pages when supported.' },
      includeEntries: { type: 'boolean', description: 'Include static entry IDs and exact source-file ownership. Defaults to false for all packs and true for one pack.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean', required: true }, readOnly: { type: 'boolean', required: true }, error: { type: 'string' }, packs: { type: 'array', items: { type: 'object', additionalProperties: true } }, coverage: { type: 'object', additionalProperties: true } } },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      if (!active) return { ok: false, readOnly: true, packs: [], error: '未配置游戏目录，无法读取内容目录。' }
      return listCatalog(nonameDir, args)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_read_catalog',
    description: 'Read one builtin or extension catalog entry/file without executing JavaScript or writing files. Use source/kind/pack and file exactly as returned by noname_list_catalog. entry selects a real static kind:id span; duplicate IDs require an unambiguous file. This does not enable writes or index migration for builtin content.',
    parameters: {
      source: { type: 'string', enum: ['builtin', 'extension'], required: true },
      kind: { type: 'string', enum: ['character', 'card', 'mode'], required: true, description: 'Pack category from the catalog.' },
      pack: { type: 'string', required: true, description: 'Exact pack ID from the catalog.' },
      file: { type: 'string', description: 'Game-relative .js file path exactly as returned by the catalog. Must belong to the selected pack.' },
      offset: { type: 'integer', description: 'UTF-16 source character offset, default 0; use nextOffset rather than splitting a Unicode character.' },
      limit: { type: 'integer', description: 'Source page budget in UTF-16 units, default 8000/max 16000; limit=1 may return 2 units for a complete Unicode character. Use pagination.nextOffset when more source evidence is needed.' },
      snapshot: { type: 'string', description: 'Prior coverage.snapshot; reject a changed source rather than mixing pages.' },
      entry: { type: 'string', description: 'Optional static entry key: character:id, card:id, skill:id, translate:id or mode:id. Omit to read the selected file or pack entry file.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean', required: true }, readOnly: { type: 'boolean', required: true }, error: { type: 'string' }, code: { type: 'string' }, file: { type: 'string' }, entry: { type: 'object', additionalProperties: true }, coverage: { type: 'object', additionalProperties: true } } },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      if (!active) return { ok: false, readOnly: true, error: '未配置游戏目录，无法读取内容目录。' }
      return readCatalog(nonameDir, args)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_write_extension',
    description: 'Write one JavaScript file. For a new extension.js pass folder and code (the complete JavaScript). Omit file for this entry. For a module also set file to its package-relative path. Validate before writing and back up existing files. Manual mode returns the assembled source. Without a game directory use manual mode for new extensions. Entry files receive extension checks; other .js files receive module syntax checks. Reuse a shared skill by ID. For ID collisions rename only the new skill and update its references. For existing files use indexed blocks or unique edits for unindexed regions. Change only the target and necessary, previously read dependencies. Full-text overwrites of existing files require editScope and preserve bytes outside it. Before submitting, compare each confirmed rule with the actual conditions, including what must be excluded. Use returned ruleFacts as partial literal evidence only. Check dynamic branches and affected behavior. Card advisories are non-blocking model feedback: verify the configured local engine loader/renderer, fix confirmed issues, then revalidate and rewrite (or return corrected manual code) before delivery; static checks do not prove in-game behavior.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Extension folder name.' },
      code: { type: 'string', description: 'Full JavaScript source text. Required for a new file or full replacement. Omit for blocks, edits or deletes.' },
      file: { type: 'string', description: 'Path only, e.g. "character/skill.js". Defaults to "extension.js". Never put source text here.' },
      style: { type: 'string', enum: ['classic', 'module'], description: 'For extension.js, omit style to infer it from the source. An explicit style selects the validation mode without fallback. A mismatch can fail validation. Other JavaScript files are checked as ES modules.' },
      kind: { type: 'string', enum: ['character', 'card', 'mechanic', 'mode'], description: 'Optional task category for structure hints. Use the actual package-relative file for each module.' },
      infoJson: { type: 'string', description: 'Companion info.json content, parsed before any source write. This does not enable arbitrary JSON file writes.' },
      idPrefix: { type: 'string', description: 'ID prefix (e.g. cs_) for the prefix-convention check.' },
      writeMode: { type: 'string', enum: ['auto', 'manual'], description: 'auto=write; manual=return code only. A matching unfinished task for this folder keeps its workshop-registered mode (user form choice); a missing or unrelated task does not override this parameter.' },
      taskId: { type: 'string', description: 'Pass the task ID on every file. A matching unfinished task for this folder supplies its write mode, generation-only policy, package layout and exact skill text for static translation checks. Keep implementation notes out of player-facing text. New split-package modules receive safe block markers on first write. Submit modules before extension.js. A missing or unrelated task never changes the requested folder or write mode.' },
      reviseSkillText: { type: 'boolean', description: 'Only for user-requested protected text revisions. Keep taskId. Match the skill ID on the target character or card, especially for duplicate names. Edit the current _info expressions together with edits, preserving all get.poptip calls unless the user explicitly requests their removal or replacement. Keep logic and metadata separate. The workshop asks for approval. Omit for initial work and ordinary fixes.' },
      blocks: { type: 'array', description: 'Block-assembly mode: submit complete new blocks for the IDs you change; everything else is kept from the old file by the tool.', items: { type: 'object', additionalProperties: false, properties: {
        id: { type: 'string', required: true, description: 'Bare ID without the kind prefix. For mode:cs_night pass kind=mode and id=cs_night.' },
        kind: { type: 'string', enum: ['skill', 'card', 'character', 'translate', 'mechanic', 'mode'], required: true, description: 'Block type.' },
        code: { type: 'string', required: true, description: 'For an existing mechanic or mode, supply just its full object literal, retaining its ID and all unrelated fields. Do not submit an export or registration call. For a property supply the complete property including its key.' },
      } } },
      edits: { type: 'array', description: 'Exact small patches for non-block regions (character registration, card list lines). find must occur exactly once in the current file.', items: { type: 'object', additionalProperties: false, properties: {
        find: { type: 'string', required: true, description: 'Verbatim text copied from the current file.' },
        replace: { type: 'string', required: true },
      } } },
      deletes: { type: 'array', items: { type: 'string' }, description: 'Property block keys to remove, e.g. skill:cs_old. Do not delete a mechanic or mode initializer in isolation.' },
      editScope: { type: 'array', items: { type: 'string' }, description: 'Required for full-text overwrites of existing files, including manual mode. Existing unique IDs (or kind:id) allowed to change; ALL other bytes, including imports, precontent, scaffolding and line endings, must remain exact. Use [] for unchanged content. Use exact edits for non-block changes; use blocks for additions/deletions.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true },
        wrote: { type: 'boolean', required: true },
        changed: { type: 'boolean' },
        style: { type: 'string'},
        file: { type: 'string' },
        fileType: { type: 'string', enum: ['entry', 'module'] },
        path: { type: 'string'},
        backup: { type: 'string'},
        errors: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { message: { type: 'string', required: true }, line: { type: 'integer' } } } },
        warnings: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          message: { type: 'string', required: true },
          code: { type: 'string' }, cardId: { type: 'string' }, file: { type: 'string' },
        } } },
        code: { type: 'string'},
        ruleFacts: { type: 'array', items: { type: 'string' } },
        indexedBlocks: { type: 'integer' },
        revisedSkillTexts: { type: 'integer' },
        infoWritten: { type: 'boolean' },
        infoError: { type: 'string'},
        draftId: { type: 'string' },
        pagination: { type: 'object', additionalProperties: true },
        error: { type: 'string'},
      } },
      render: (args, value) => renderExtensionWrite(args, value),
    },
    async execute(args, exec) {
      try {
        // 只继承本次目标包的任务约定；失效或无关任务不改变明确的操作目标。
        const task = args.taskId ? await getTask(dshHomeDir, args.taskId) : null
        const writeContext = resolveWriteContext({ args, task, active })
        args = writeContext.args
        if (writeContext.error) return { ok: false, wrote: false, error: writeContext.error }
        const root = writeContext.generationOnly ? null : nonameDir
        const run = () => args.reviseSkillText === true
          ? reviseSkillText({
            home: dshHomeDir, root, task, args, exec, ask: askSkillTextRevision,
            isCurrent: () => root === null || (active && nonameDir === root),
          })
          : writeExtension(root, args)
        const session = exec?.agent?.session
        const result = session && root ? await directNotes.write(session, root, args, run) : await run()
        if (result.wrote && result.backup) {
          try { await recordBackup(root, args.folder, result.backup) }
          catch (error) { result.warnings = [...(result.warnings || []), { message: '代码已写入且备份文件已创建，但备份登记失败：' + error.message }] }
        }
        if (result.ok && !result.wrote && typeof result.code === 'string' && args.writeMode === 'manual' &&
            task?.status === 'open' && task.id === args.taskId && result.file && !args.reviseSkillText) {
          const errors = generatedOutputs.checkModule({
            owner: generatedOutputOwner(exec), task, folder: args.folder, file: result.file, code: result.code,
          })
          if (errors.length) return { ok: false, wrote: false, file: result.file, errors, warnings: result.warnings }
        }
        if (!result.wrote && result.ok && typeof result.code === 'string' && result.code.length > 16000) {
          const owner = generatedOutputOwner(exec)
          const draftId = generatedOutputs.add({ folder: args.folder, file: result.file, code: result.code, owner })
          const page = generatedOutputs.read({ draftId, folder: args.folder, owner })
          return { ...result, code: page.code, draftId, pagination: page.pagination }
        }
        return result
      } catch (error) {
        return { ok: false, wrote: false, error: error.message }
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_copy_images',
    description: 'Copy user-selected local images into the extension image folder (image/). Pass taskId only for the character portrait or card image; the first image is recorded as delivered. Copy faction icons separately without taskId.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Extension folder name.' },
      taskId: { type: 'string', description: 'Optional task association for the first image. Only matching, open tasks are updated; stale or unrelated tasks do not prevent copying to folder.' },
      images: {
        type: 'array', required: true,
        description: 'Images to copy.',
        items: {
          type: 'object', additionalProperties: false,
          properties: {
            source: { type: 'string', required: true, description: 'Absolute local source path.' },
            target: { type: 'string', required: true, description: 'File name, e.g. ts_muou.jpg; a redundant image/ prefix is accepted. No other directories or traversal.' },
          },
        },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true, description: 'All file copies succeeded. Task registration and archival have separate outcomes.' },
        copied: { type: 'array', items: { type: 'string' } },
        errors: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          source: { type: 'string' }, target: { type: 'string' }, error: { type: 'string', required: true },
        } } },
        files: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          index: { type: 'integer' }, source: { type: 'string' }, target: { type: 'string' }, ok: { type: 'boolean' }, error: { type: 'string' },
        } } },
        copyStatus: { type: 'string', enum: ['success', 'partial', 'failed'] },
        registration: { type: 'object', additionalProperties: false, properties: {
          status: { type: 'string', enum: ['registered', 'skipped', 'failed'] }, reason: { type: 'string' }, error: { type: 'string' },
        } },
        archive: { type: 'object', additionalProperties: false, properties: {
          status: { type: 'string', enum: ['success', 'not_needed', 'failed'] }, error: { type: 'string' },
        } },
        nextSteps: { type: 'array', items: { type: 'string' } },
        autoCompleted: { type: 'boolean' },
        warning: { type: 'string' },
      } },
      render: (args, value) => renderImageCopy(args, value),
    },
    async execute(args) {
      if (!active) return { ok: false, errors: [{ error: '未配置 nonameDir,无法复制图片。' }] }
      return mediaToolResult(await mediaDelivery.images(nonameDir, dshHomeDir, args))
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_copy_videos',
    description: 'Copy user-selected local videos into extension/<folder>/video/ without shell commands. Supports mp4/webm/m4v/mov/ogv; this copies bytes, not transcoding or playback validation. Use returned video/ paths in code. Existing files require overwrite:true and are backed up before atomic replacement. Does not complete image/audio tasks.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Existing extension folder name.' },
      overwrite: { type: 'boolean', description: 'Default false. Set true to update an existing video; the old bytes are backed up first.' },
      videos: {
        type: 'array', required: true, description: 'Videos to copy into video/.',
        items: { type: 'object', additionalProperties: false, properties: {
          source: { type: 'string', required: true, description: 'Absolute local path to a video file.' },
          target: { type: 'string', required: true, description: 'Plain file name only, e.g. huis_qiyue.mp4. Keep the source extension; no directories.' },
        } },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true },
        copied: { type: 'array', items: { type: 'string' } },
        backups: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { target: { type: 'string' }, path: { type: 'string' } } } },
        errors: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { source: { type: 'string' }, target: { type: 'string' }, error: { type: 'string' } } } },
        warnings: { type: 'array', items: { type: 'string' } },
      } },
      render: (_args, value) => [{ type: 'text', text: [
        value.ok ? '视频复制完成。' : '视频复制未全部完成。',
        ...(value.copied || []).map(file => '已复制：' + file),
        ...(value.backups || []).map(item => '原视频备份：' + item.target + ' → ' + item.path),
        ...(value.errors || []).map(item => '失败：' + (item.target || item.source || '视频复制') + '：' + item.error),
        ...(value.warnings || []),
        '按返回路径引用素材；复制成功不代表已验证游戏内播放。',
      ].join('\n') }],
    },
    async execute(args) {
      if (!active) return { ok: false, copied: [], backups: [], errors: [{ source: '', target: '', error: '未配置 nonameDir，无法复制视频。' }] }
      return copyVideos(nonameDir, args)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_copy_audio',
    description: 'Copy user-provided local voice mp3 files into the extension audio folder (audio/skill for skill voices, audio/die for death voices). NEVER copies into the game core audio directory. Pass taskId (plus skill for skill voices) to record delivery so the task can auto-complete.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Extension folder name.' },
      taskId: { type: 'string', description: 'Optional task association. Only matching, open tasks are updated; stale or unrelated tasks do not prevent copying to folder.' },
      audios: {
        type: 'array', required: true,
        description: 'Voice files to copy. One entry per mp3; a skill may have any number of them.',
        items: {
          type: 'object', additionalProperties: false,
          properties: {
            source: { type: 'string', required: true, description: 'Absolute local source path (.mp3).' },
            target: { type: 'string', required: true, description: 'audio/ relative path: skill/<skillId><n>.mp3 (n = 1,2,3… matching the audio count in skill code) or die/<characterId><n>.mp3. One redundant audio/ prefix is accepted; no other directories or traversal.' },
            skill: { type: 'string', description: 'For skill/ targets: the skill display name from the task message (records delivery to that skill). die/ targets do not need it.' },
          },
        },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true, description: 'All file copies succeeded. Task registration and archival have separate outcomes.' },
        copied: { type: 'array', items: { type: 'string' } },
        errors: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          source: { type: 'string' }, target: { type: 'string' }, error: { type: 'string', required: true },
        } } },
        files: { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
          index: { type: 'integer' }, source: { type: 'string' }, target: { type: 'string' }, ok: { type: 'boolean' }, error: { type: 'string' },
        } } },
        copyStatus: { type: 'string', enum: ['success', 'partial', 'failed'] },
        registration: { type: 'object', additionalProperties: false, properties: {
          status: { type: 'string', enum: ['registered', 'skipped', 'failed'] }, reason: { type: 'string' }, error: { type: 'string' },
        } },
        archive: { type: 'object', additionalProperties: false, properties: {
          status: { type: 'string', enum: ['success', 'not_needed', 'failed'] }, error: { type: 'string' },
        } },
        nextSteps: { type: 'array', items: { type: 'string' } },
        autoCompleted: { type: 'boolean' },
      } },
      render: (args, value) => renderAudioCopy(args, value),
    },
    async execute(args) {
      if (!active) return { ok: false, errors: [{ error: '未配置 nonameDir,无法复制配音。' }] }
      return mediaToolResult(await mediaDelivery.audios(nonameDir, dshHomeDir, args))
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_record_notes',
    description: 'Optional, for direct chat without taskId. After finishing successful source changes, record once per package this turn only if you verified a new, reusable engine pitfall. Skip routine work, known notes and speculation. With a task ID use noname_skills_written instead.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Exact extension folder modified this turn.' },
      notes: { type: 'array', required: true, items: { type: 'string' }, description: 'Choose one or two lessons before submitting (max 500 characters each). State the condition, observable failure and verified remedy in your own words. Skip progress reports, tool logs and routine API usage. No extra research or retries.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true },
        notesStored: { type: 'integer' },
        gameVersion: { type: 'string' },
        error: { type: 'string' },
      } },
      render: (_args, value) => [{
        type: 'text',
        text: !value.ok ? value.error : value.notesStored
          ? '扩展包已记录 ' + value.notesStored + ' 条注意点。' + (value.gameVersion ? '无名杀 ' + value.gameVersion : '游戏版本未知，模型不会自动参考。')
          : '没有新增注意点，重复、空白、非文本或超过 500 字的内容已略过，无需重试。',
      }],
    },
    execute(args, exec) {
      return directNotes.save(exec?.agent?.session, active ? nonameDir : null, args)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'noname_skills_written',
    description: 'Skip this tool for direct requests without a task ID. Mark only skills implemented or repaired, validated and written or manually delivered in this round as awaiting user in-game test. Initial implementation covers the whole task; later feedback must include only the skills actually changed. Already confirmed skills stay confirmed by default. If this round actually changes a confirmed skill, explicitly include that name in both skills and retestSkills to require a fresh user test. Never copy the entire task list into retestSkills. For mode tasks, use rule-node names verbatim; new rule nodes are registered dynamically.',
    parameters: {
      taskId: { type: 'string', required: true, description: 'Task ID from the task message, verbatim.' },
      skills: { type: 'array', required: true, items: { type: 'string' }, description: 'Only skill display names actually implemented or repaired in this round (mode task: rule-node names, registered dynamically).' },
      retestSkills: { type: 'array', items: { type: 'string' }, description: 'OPTIONAL exact names of previously confirmed skills actually changed in this round and requiring another user test. Must be a subset of skills. Omit for untouched confirmed skills; never copy the full task list.' },
      notes: { type: 'array', items: { type: 'string' }, description: 'Omit by default. Choose at most two new, verified, reusable engine pitfalls per delivery (max 500 characters each), most useful first. Give the condition, observable consequence and reliable workaround. Skip progress, tool logs, routine API descriptions, speculation and repeats. No extra research or retries for notes.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: {
        ok: { type: 'boolean', required: true },
        marked: { type: 'integer' },
        reopened: { type: 'boolean' },
        preservedConfirmed: { type: 'array', items: { type: 'string' } },
        missing: { type: 'array', items: { type: 'string' } },
        notesStored: { type: 'integer' },
        confirmed: { type: 'integer' },
        total: { type: 'integer' },
        autoCompleted: { type: 'boolean' },
        error: { type: 'string'},
      } },
      render: (_args, value) => [{
        type: 'text',
        text: value.ok
          ? `已标记 ${value.marked} 个技能待测试(确认 ${value.confirmed}/${value.total})${value.preservedConfirmed && value.preservedConfirmed.length ? `,保留 ${value.preservedConfirmed.length} 个技能的确认状态` : ''}${value.notesStored ? `，本次记录 ${value.notesStored} 条注意点` : ''}。${value.marked ? '告诉用户:可以进游戏测试了,测试通过请在任务列表点「✅ 确认无误」。' : '本次没有新增待测技能,无需重复确认。'}`
          : `标记失败: ${value.error}`,
      }],
    },
    async execute(args) {
      if (!active && !(await getTask(dshHomeDir, args.taskId))?.generationOnly) {
        return { ok: false, error: '未配置有效的游戏目录，无法更新此任务。' }
      }
      const version = active && args.notes?.length ? await readNonameVersion(nonameDir) : ''
      const result = await markSkillsWritten(dshHomeDir, args, version)
      if (!result.ok) {
        // missing 分支可能没有 error 字段；仅返回已定义的字段，满足 lossless JSON 的序列化要求。
        const detail = result.error
          || ((result.missing || []).length
            ? '这些名称不在任务技能清单里: ' + result.missing.join('、')
              + ((result.task && result.task.skills || []).length
                ? '(任务技能节点: ' + result.task.skills.map((s) => s.name).join('、') + ')——skills 参数必须逐字使用任务技能节点的名称'
                : '')
            : '任务更新失败。')
        return { ok: false, error: detail }
      }
      return { ok: true, marked: result.marked, preservedConfirmed: result.preservedConfirmed, missing: result.missing, reopened: Boolean(result.reopened), notesStored: result.notesStored || 0, confirmed: result.task.skills.filter((s) => s.status === 'confirmed').length, total: result.task.skills.length, autoCompleted: false }
    },
  }))

  }
  ctx.provide('nonameKitTools', createPresetToolRegistrar(registerDeveloperTools))

  const pickPath = createPathPicker({ directoryPicker: () => ctx.get?.('directoryPicker')?.capability?.() })

  // 扩展源码写入保护
  // 始终注册,内部动态判断 active:工坊向导热初始化后立即生效。
  // 判定逻辑在 src/guard.js(纯函数、有单测):路径归一化(反斜杠/正斜杠/
  // git-bash 盘符/.. 折叠)→ 归属判断;bash 另做"先 cd 进保护目录再相对写"
  // 的组合判定,并区分读写(纯读命令照旧放行)。
  ctx.tools.guard((exec) => {
    if (!active || !GUARDED_TOOLS.has(exec.name)) return undefined
    const protectRoot = extRootOf(nonameDir)
    // 相对路径的解析基准:会话工作目录(DSH 写工具用的就是它)→ 进程 cwd → 游戏目录
    const baseDirs = []
    let sessionCwd
    try {
      sessionCwd = readWorkingDirectory(ctx, exec.agent)
      if (typeof sessionCwd === 'string' && sessionCwd) baseDirs.push(sessionCwd)
      const originalCwd = exec.agent?.session?.header?.cwd
      if (typeof originalCwd === 'string' && originalCwd && originalCwd !== sessionCwd) baseDirs.push(originalCwd)
    } catch {
      return guardMessage('无法核对当前工作目录,请恢复工作目录服务后重试')
    }
    try {
      /* custom-bash 的 workdir 参数优先于会话 cwd——不推进来就是个现成旁路
       * (`bash{command:"cat > extension.js", workdir:"…/extension/pk"}`) */
      const workdir = exec.arguments?.workdir
      if (typeof workdir === 'string' && workdir) {
        baseDirs.unshift(workdir)
        // 原生 shell 与自定义 bash 都将相对 workdir 解析到当前会话目录。
        if ((exec.name === 'pwsh' || exec.name === 'tool:pwsh' || exec.name === 'bash' || exec.name === 'tool:bash') && typeof sessionCwd === 'string' && sessionCwd) {
          baseDirs.unshift(resolve(sessionCwd, workdir))
        }
      }
    } catch { /* 无该参数 */ }
    baseDirs.push(process.cwd(), nonameDir)
    if (exec.name === 'bash' || exec.name === 'tool:bash' || exec.name === 'pwsh' || exec.name === 'tool:pwsh') {
      const check = exec.name === 'pwsh' || exec.name === 'tool:pwsh' ? powershellGuardReason : bashGuardReason
      const reason = check(String(exec.arguments?.command ?? ''), protectRoot, baseDirs)
      return reason ? guardMessage(reason) : undefined
    }
    if (exec.name === 'apply_patch' || exec.name === 'tool:apply_patch') {
      const reason = patchGuardReason(exec.arguments?.input, protectRoot, baseDirs)
      return reason ? guardMessage(reason) : undefined
    }
    const path = pathArgOf(exec)
    if (path && pathHitsProtected(path, protectRoot, baseDirs)) {
      return guardMessage(`写入目标落在游戏 extension 目录内(${path})`)
    }
    return undefined
  })

  // 工坊 HTTP 接口：状态、配置、历史和回滚
  // 可选注入:只有组合了 webServer 的部署(web UI)才挂路由;
  // headless 等无网页面部署里跳过,不阻塞启动。
  ctx.inject(['webServer'], (webCtx) => {
    const heartbeat = bridge && createHeartbeatListener(bridge, readSettingsFile().onlineBridgePort)
    function rememberBridgePort(port) {
      try {
        const next = readSettingsFile()
        if (next.onlineBridgeToken === bridgeToken && next.onlineBridgePort !== port) {
          next.onlineBridgePort = port
          writeJsonAtomicSync(settingsPath, next)
        }
      } catch (error) {
        console.warn('[noname-kit] 无法保存心跳端口，下次启动可能需要重新绑定:', error.message)
      }
    }
    const unregister = webCtx.webServer.register({ kind: 'prefix', path: '/noname-kit-api', handler: async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      function json(status, body) {
        const bodyText = JSON.stringify(body)
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
        res.end(bodyText)
      }
      /* 工坊接口校验请求对端、Host 或 Origin 及内容类型，限制跨站和 DNS 重绑定请求。游戏心跳另有本地来源和 token 校验。 */
      const isLoopbackName = (h) => h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1'
      const originName = (o) => { try { return new URL(o).hostname } catch { return '' } }
      // Headers cannot authenticate the transport peer. The game bridge is also
      // local: its token is an additional check, not remote workshop authentication.
      const remote = String(req.socket?.remoteAddress || '')
      const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
      if (!loopback) {
        return json(403, { ok: false, error: '工坊接口仅接受本机发起的请求；远程来源不能读取提议或授权。' })
      }
      /* 游戏心跳桥允许空 Origin 或回环来源，端口可以不同于插件 Host；拒绝外站来源，保护心跳、事件与命令队列。 */
      if (url.pathname === '/noname-kit-api/online/bridge') {
        const origin = String(req.headers.origin || '')
        if (origin && !isLoopbackName(originName(origin))) {
          return json(403, { ok: false, error: '仅接受本机游戏页面的心跳(Origin 校验未通过)' })
        }
      }
      /* GET 请求提供 Host 时，仅接受 IP 字面量或本机名称，防止域名重绑定后读取工坊数据。 */
      if (req.method === 'GET') {
        const hostName = String(req.headers.host || '').replace(/:\d+$/, '')
        const ipLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostName) || /^\[[0-9a-fA-F:]+\]$/.test(hostName)
        if (hostName && !ipLiteral && !isLoopbackName(hostName)) {
          return json(403, { ok: false, error: '请用 127.0.0.1、localhost 或本机 IP 打开工坊页面(当前域名访问被安全策略拒绝)' })
        }
      }
      const phoneFile = phoneEngine && req.method === 'POST' && url.pathname === '/noname-kit-api/pick-path' &&
        req.headers['content-type'] === 'application/octet-stream'
      if (url.pathname !== '/noname-kit-api/online/bridge') {
        const origin = String(req.headers.origin || '')
        const host = String(req.headers.host || '')
        const allowed = (o) => {
          if (!o) return true
          try {
            const u = new URL(o)
            return isLoopbackName(u.hostname) && u.host === host
          } catch { return false }
        }
        /* 无 Origin 的本机请求允许继续。前面的 socket 检查已拒绝远程对端。 */
        if (!allowed(origin)) {
          return json(403, { ok: false, error: '仅接受来自本机工坊页面的请求(Origin 校验未通过)' })
        }
        /* 只有手机选取的素材走二进制流，其他工坊请求仍使用 JSON。 */
        const ctype = String(req.headers['content-type'] || '')
        if (!phoneFile && req.method !== 'GET' && ctype && !ctype.includes('application/json')) {
          return json(415, { ok: false, error: '请求必须是 application/json' })
        }
      }
      const readBody = async () => {
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 1_048_576) {
            /* 1MB 上限:超大 body 会让 JSON.parse 同步阻塞事件循环 */
            throw Object.assign(new Error('请求体过大(超过 1MB)'), { statusCode: 413 })
          }
          chunks.push(chunk)
        }
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        // JSON 根节点不是对象时，按空请求处理。
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      }
      try {
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/pick-path') {
          if (phoneFile) {
            const result = await storePickedFile(ctx.get('attachments'), url.searchParams.get('kind'), url.searchParams.get('name'), req)
            return json(result.ok ? 200 : 400, result)
          }
          if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return json(415, { ok: false, error: '请选择有效的文件类型。' })
          const { kind } = await readBody()
          if (res.destroyed) return
          const closed = new AbortController()
          const cancel = () => closed.abort()
          res.once('close', cancel)
          try {
            const result = await pickPath(kind, AbortSignal.any([closed.signal, AbortSignal.timeout(300_000)]))
            if (!res.destroyed) return json(result.ok ? 200 : 400, result)
          } finally {
            res.off('close', cancel)
          }
          return
        }
        // 教程随插件安装，首次配置游戏目录前也能读。这里只提供阅读器和内置图文。
        if (req.method === 'GET' && url.pathname.startsWith('/noname-kit-api/tutorial/')) {
          if (req.headers['sec-fetch-site'] === 'cross-site') return json(403, { error: '请从本机工坊打开教程。' })
          const file = url.pathname.slice('/noname-kit-api/tutorial/'.length)
          const type = file === 'tutorial.js' ? 'text/javascript; charset=utf-8'
            : file === 'tutorial.css' ? 'text/css; charset=utf-8'
              : file === 'index.md' ? 'text/markdown; charset=utf-8'
                : /^[a-z][a-z0-9-]*\.webp$/.test(file) ? 'image/webp' : null
          if (!type) return json(404, { error: '没有这份教程资源。' })
          const base = file === 'tutorial.js' || file === 'tutorial.css' ? './src/' : './docs/tutorial/'
          let bytes
          try { bytes = readFileSync(new URL(base + file, import.meta.url)) }
          catch { return json(404, { error: '教程文件缺失，请检查插件安装。' }) }
          res.writeHead(200, {
            'content-type': type, 'x-content-type-options': 'nosniff',
            'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin',
          })
          return res.end(bytes)
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/catalog/characters') {
          if (!active) return json(503, { error: '请先配置游戏目录。' })
          return json(200, await listCharacters(nonameDir, url.searchParams.get('source'), url.searchParams.get('refresh') === '1'))
        }
        if (req.method === 'POST' && ['/noname-kit-api/project/export', '/noname-kit-api/project/simulate', '/noname-kit-api/project/download-images', '/noname-kit-api/catalog/characters'].includes(url.pathname)) {
          if (!active) return json(503, { error: '请先配置游戏目录。' })
          if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return json(403, { error: '请从本机工作台操作。' })
          if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return json(415, { error: '请使用有效的 JSON 数据。' })
          const body = await readBody()
          if (res.destroyed) return
          const closed = new AbortController()
          const cancel = () => closed.abort()
          res.once('close', cancel)
          try {
            const project = url.pathname.endsWith('/characters')
              ? await importCharacter(nonameDir, body, closed.signal, dshHomeDir)
              : url.pathname.endsWith('/export')
              ? await exportProject(nonameDir, body.folder, closed.signal)
              : url.pathname.endsWith('/download-images')
              ? await downloadProjectImages(nonameDir, dshHomeDir, body, closed.signal)
              : await simulateProject(nonameDir, body.folder, body, closed.signal, dshHomeDir)
            if (!res.destroyed) return json(200, project)
          } catch (error) {
            if (!res.destroyed) return json(400, { error: error.message })
          } finally {
            res.off('close', cancel)
          }
          return
        }
        if (req.method === 'GET' && url.pathname.startsWith('/noname-kit-api/project')) {
          const route = url.pathname.slice('/noname-kit-api/'.length)
          const headers = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' }
          if (req.headers['sec-fetch-site'] === 'cross-site') return json(403, { ok: false, error: '只能从本机工坊读取项目。' })
          if (['project-ui.js', 'project-source.js', 'project-acorn.mjs', 'project.css'].includes(route)) {
            const path = route === 'project-acorn.mjs' ? import.meta.resolve('acorn') : './src/' + route
            const bytes = readFileSync(new URL(path, import.meta.url))
            res.writeHead(200, { ...headers, 'content-type': route.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' })
            return res.end(bytes)
          }
          if (!active) return json(503, { ok: false, error: '请先在工坊设置中配置游戏目录。' })
          const folder = url.searchParams.get('folder'), file = url.searchParams.get('file')
          try {
            if (route === 'project') return json(200, await readProject(nonameDir, folder, dshHomeDir))
            if (route === 'project/character-source') {
              return json(200, await readHeroSource(nonameDir, folder, {
                id: url.searchParams.get('id'), file, start: Number(url.searchParams.get('start')),
                snapshot: url.searchParams.get('snapshot')
              }))
            }
            if (route === 'project/source') return json(200, await readProjectSource(nonameDir, folder, file, url.searchParams.has('line') ? Number(url.searchParams.get('line')) : null))
            if (route === 'project/image' || route === 'project/character-image') {
              const { bytes, type } = route === 'project/image'
                ? await readProjectImage(nonameDir, folder, file, dshHomeDir)
                : await readCharacterImage(nonameDir, url.searchParams.get('source'), url.searchParams.get('pack'), url.searchParams.get('id'))
              res.writeHead(200, { ...headers, 'content-type': type, 'content-length': bytes.length })
              return res.end(bytes)
            }
          } catch (error) {
            return json(400, { ok: false, error: error.message })
          }
          return json(404, { ok: false, error: '未知的项目请求。' })
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/icon.png') {
          if (!iconResource) {
            const bytes = readFileSync(new URL('./docs/icon-small.png', import.meta.url))
            iconResource = { bytes, etag: '"' + createHash('sha256').update(bytes).digest('hex') + '"' }
          }
          const headers = { 'content-type': 'image/png', 'cache-control': 'private, max-age=0, must-revalidate', etag: iconResource.etag, 'x-content-type-options': 'nosniff' }
          if (req.headers['if-none-match'] === iconResource.etag) {
            res.writeHead(304, headers)
            return res.end()
          }
          res.writeHead(200, { ...headers, 'content-length': iconResource.bytes.length })
          return res.end(iconResource.bytes)
        }
        // 初始化三件套:任何状态下都可用(否则没配置时连向导都没法用)
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/status') {
          return json(200, { active, ...directoryInfo() })
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/detect') {
          // 结果缓存 60 秒:用户反复点扫描按钮时不要反复读盘
          if (detectCache.at && Date.now() - detectCache.at < 60_000) {
            return json(200, { candidates: detectCache.list })
          }
          const candidates = await detectCandidates()
          detectCache.at = Date.now()
          detectCache.list = candidates
          return json(200, { candidates })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/init') {
          const body = await readBody()
          const result = setActive(body.nonameDir)
          if (result.error) return json(400, { ok: false, error: result.error })
          const next = readSettingsFile()
          next.nonameDir = nonameDir
          writeJsonAtomicSync(settingsPath, next)
          console.log(`[noname-kit] 工坊向导已启用游戏目录: ${nonameDir}`)
          return json(200, { ok: true, nonameDir, adjustedFrom: result.adjustedFrom })
        }
        // 工坊设置(⚙ 子页):bash 输出阀门等。任何状态可读写;bash 阀门
        // 由 custom-bash 在新会话挂载时读取,保存后对新会话生效。
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/settings') {
          // 读文件而不是用启动时的 saved 快照:否则保存后刷新页面会看到改动前的值
          const current = readSettingsFile()
          return json(200, {
            version: pkg.version,
            phoneEngine,
            ...directoryInfo(),
            extensions: active ? listExtensionFolders(nonameDir, url.searchParams.get('allExtensions') === '1' ? Infinity : 100) : [],
            bashMaxOutputBytes: clampBashMaxOutput(current.bashMaxOutputBytes) ?? BASH_MAX_OUTPUT_DEFAULT,
            updateCheck: current.updateCheck !== false,
          })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/settings') {
          const body = await readBody()
          const next = readSettingsFile()
          const applied = []
          if (body.bashMaxOutputBytes !== undefined) {
            const v = clampBashMaxOutput(body.bashMaxOutputBytes)
            if (v === null) return json(400, { ok: false, error: `bashMaxOutputBytes 必须是 ${BASH_MAX_OUTPUT_MIN}~${BASH_MAX_OUTPUT_MAX} 之间的整数` })
            next.bashMaxOutputBytes = v
            applied.push(`bash 单次输出上限 ${v} 字节`)
          }
          if (body.updateCheck !== undefined) {
            next.updateCheck = Boolean(body.updateCheck)
            applied.push(`启动时检查更新 ${next.updateCheck ? '开' : '关'}`)
          }
          if (!applied.length) return json(400, { ok: false, error: '没有可保存的设置项' })
          writeJsonAtomicSync(settingsPath, next)
          console.log(`[noname-kit] 设置已保存:${applied.join(' / ')}(新会话生效)`)
          return json(200, {
            ok: true,
            bashMaxOutputBytes: clampBashMaxOutput(next.bashMaxOutputBytes) ?? BASH_MAX_OUTPUT_DEFAULT,
            updateCheck: next.updateCheck !== false,
          })
        }
        // 无游戏目录的新建手动任务也能使用 DSH 的任务登记处。
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/tasks') {
          const openOnly = url.searchParams.get('open') === '1'
          return json(200, { tasks: await listTasks(dshHomeDir, { openOnly }) })
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/mechanics') {
          if (!active) return json(503, { ok: false, mechanics: [], error: 'noname-kit 未配置 nonameDir(或目录无效)，无法读取机制' })
          const result = await listMechanics(nonameDir, url.searchParams.get('folder'))
          return json(result.ok ? 200 : 400, result)
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks') {
          const body = await readBody()
          const mechanism = validateTaskMechanics(body)
          if (!mechanism.ok) return json(400, mechanism)
          const generationOnly = !active
          if (generationOnly && !(body.writeMode === 'manual' && body.packageMeta != null && !body.target && !mechanism.mechanicIds.length)) {
            return json(503, { ok: false, error: '请在工坊「设置」配置有效的游戏目录。新建扩展包可选择「手动复制」直接提交。' })
          }
          let mechanicWarnings = []
          if (!generationOnly && (body.packageLayout != null || body.characterLayout != null || body.type === 'mechanic' || mechanism.mechanicIds.length)) {
            let packageExists = false
            try {
              const { full } = safeFolderPath(nonameDir, typeof body.folder === 'string' ? body.folder.trim() : body.folder)
              try {
                if (!statSync(full).isDirectory()) throw new Error('目标扩展包路径不是目录。')
                packageExists = true
              } catch (error) { if (error.code !== 'ENOENT') throw error }
              if (packageExists && body.packageMeta != null &&
                  ['extension.js', 'extension.ts'].some(file => existsSync(join(full, file)))) {
                return json(400, { ok: false, error: '目标扩展包已存在。请切换到「编辑已有扩展包」，再选择「创建新」添加内容。' })
              }
            } catch (error) { return json(400, { ok: false, error: error.message }) }
            // New packages have no mechanism declarations yet. References and edits always need an existing package.
            if ((body.type === 'mechanic' || mechanism.mechanicIds.length) && (packageExists || mechanism.mechanicIds.length || body.target)) {
              const catalog = await listMechanics(nonameDir, body.folder.trim())
              if (!catalog.ok) return json(400, catalog)
              mechanicWarnings = catalog.warnings || []
              const available = new Map(catalog.mechanics.map(item => [item.id, item]))
              for (const id of mechanism.mechanicIds) {
                const existing = available.get(id)
                if (!existing || existing.kind === 'global-rule') {
                  return json(400, { ok: false, error: `机制「${id}」不存在、无法唯一识别或属于全局规则，不能作为技能引用。`, warnings: catalog.warnings || [] })
                }
              }
              if (body.type === 'mechanic') {
                const existing = available.get(mechanism.mechanic.id)
                if (body.target) {
                  if (!existing || existing.kind !== mechanism.mechanic.kind) return json(400, { ok: false, error: '待编辑机制不存在或类型已变化，请刷新机制列表；编辑须保留原 ID 和 kind。', warnings: catalog.warnings || [] })
                  const proposal = mechanism.mechanic
                  const hasOtherChanges = proposal.kind === 'skill-type' ? proposal.parameters
                    : proposal.kind === 'global-rule' && (proposal.activation || proposal.scope || proposal.end)
                  if (body.onlineRequested !== true && body.title.trim() === existing.name.trim() && proposal.description === existing.description.trim() &&
                      !proposal.rules && !proposal.invocation && !hasOtherChanges) {
                    return json(400, { ok: false, error: '请至少修改一处机制内容。可单独修改名称、规则说明、调用时机、判定与结算或此类别的其他字段。' })
                  }
                } else {
                  if (existing || catalog.unavailableIds?.includes(mechanism.mechanic.id)) return json(400, { ok: false, error: '此扩展包已定义同 ID 机制，或该 ID 的声明无效/重复；请先编辑或修复已有定义。', warnings: mechanicWarnings })
                }
              }
            }
          }
          const result = await createTask(dshHomeDir, body, { generationOnly })
          return json(result.ok ? 200 : 400, { ...result, ...(mechanicWarnings.length ? { warnings: mechanicWarnings } : {}) })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/feedback') {
          const body = await readBody()
          if (!active && !(await getTask(dshHomeDir, body.taskId))?.generationOnly) return json(503, { error: '未配置有效的游戏目录，无法更新此任务。' })
          const result = await skillFeedback(dshHomeDir, body)
          return json(result.ok ? 200 : 400, result)
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/skill-status') {
          const body = await readBody()
          if (!active && !(await getTask(dshHomeDir, body.taskId))?.generationOnly) return json(503, { error: '未配置有效的游戏目录，无法更新此任务。' })
          const result = await setSkillStatus(dshHomeDir, body)
          if (!result.ok) return json(400, result)
          let archived = { totalTasks: 0 }
          if (result.autoCompleted && active) {
            archived = await archiveTask(nonameDir, {
              folder: result.task.folder, taskId: result.task.id, kind: result.task.type,
              /* 仅对需要图片的任务生成缺图提示；模式任务和编辑已有条目的任务豁免图片条件。 */
              summary: '全部技能确认无误' + ((result.task.imageFile || result.task.type === 'mode' || result.task.type === 'mechanic' || result.task.target) ? '' : '(注意:缺图片)'),
              notes: result.task.notes, noteVersions: result.task.noteVersions, rounds: result.task.rounds,
            }).catch(() => ({ totalTasks: 0 }))
          }
          return json(200, { ok: true, autoCompleted: result.autoCompleted, confirmed: result.confirmed, total: result.total, archived: archived.totalTasks })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/image') {
          // 补图 = 复制文件进扩展包 image/ + 登记进任务(一步到位)
          if (!active) return json(503, { error: 'noname-kit 未配置 nonameDir(或目录无效)' })
          const body = await readBody()
          if (!body.taskId) return json(400, { ok: false, error: '缺少 taskId' })
          // This read preserves the API's 404; the lock repeats all checks before copying.
          if (!(await getTask(dshHomeDir, body.taskId))) return json(404, { ok: false, error: '任务不存在，请刷新任务列表后重试' })
          const src = String(body.source || '').trim()
          if (!src) return json(400, { ok: false, error: '图片本地路径为空' })
          const fileName = String(body.fileName || '').trim() || src.split(/[\\/]/).pop() || ''
          const result = await mediaDelivery.images(nonameDir, dshHomeDir, {
            taskId: body.taskId, folder: body.folder, images: [{ source: src, target: fileName }],
          }, { requireTask: true })
          return json(result.ok ? 200 : 400, { ...result, ...(!result.ok ? { error: result.errors.map(e => e.error).join('; ') } : {}) })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/audio') {
          // Both routes share the tool preflight and keep registration inside the task lock.
          if (!active) return json(503, { error: 'noname-kit 未配置 nonameDir(或目录无效)' })
          const body = await readBody()
          if (!body.taskId) return json(400, { ok: false, error: '缺少 taskId' })
          const src = String(body.source || '').trim()
          if (!src) return json(400, { ok: false, error: '配音本地路径为空' })
          const result = await mediaDelivery.audios(nonameDir, dshHomeDir, {
            taskId: body.taskId, folder: body.folder,
            audios: [{ source: src, target: String(body.target || '').trim(), skill: body.skill }],
          }, { requireTask: true })
          return json(result.ok ? 200 : 400, { ...result, ...(!result.ok ? { error: result.errors.map(e => e.error).join('; ') } : {}) })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/rename') {
          const result = await renameTask(dshHomeDir, await readBody())
          return json(result.ok ? 200 : 400, result)
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/delete') {
          const body = await readBody()
          if (!active && !(await getTask(dshHomeDir, body.taskId))?.generationOnly) return json(503, { error: '未配置有效的游戏目录，无法更新此任务。' })
          const result = await deleteTask(dshHomeDir, body.taskId)
          return json(result.ok ? 200 : 400, result)
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/reopen') {
          // 重新打开已完成任务，供补图或再次确认后归档。
          const body = await readBody()
          if (!active && !(await getTask(dshHomeDir, body.taskId))?.generationOnly) return json(503, { error: '未配置有效的游戏目录，无法更新此任务。' })
          const result = await reopenTask(dshHomeDir, body)
          return json(result.ok ? 200 : 400, result)
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/tasks/complete') {
          const body = await readBody()
          if (!active && !(await getTask(dshHomeDir, body.taskId))?.generationOnly) return json(503, { error: '未配置有效的游戏目录，无法更新此任务。' })
          const done = await completeById(dshHomeDir, body)
          if (!done.ok) return json(400, done)
          const archived = active ? await archiveTask(nonameDir, {
            folder: done.task.folder, taskId: done.task.id, kind: done.task.type,
            summary: body.summary || done.task.summary || '手动标记完成',
            notes: done.task.notes,
            noteVersions: done.task.noteVersions, rounds: Math.max(body.rounds || 1, done.task.rounds || 1),
          }).catch(() => ({ totalTasks: 0 })) : { totalTasks: 0 }
          return json(200, { ok: true, task: done.task, totalTasks: archived.totalTasks })
        }
        // 版本与一致性(⚙ 设置页):刻意放在下面这道 503 闸门之前 —— 没配游戏目录
        // 的新用户正是最需要看到「preset 未安装」的时候。
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/update') {
          return json(200, await updatePayload(false))
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/update/check') {
          return json(200, await updatePayload(true))
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/preset/install') {
          if (declarativePreset) {
            return json(200, {
              ok: false,
              error: '当前 DSH(0.1.7+)的 preset 是声明式的,随插件自动就位并随插件更新——无需也不可手动重装。改动要生效请重启 dsh。',
              preset: readPresetStatus(),
            })
          }
          const result = installPreset({ presetDir, bundledDir })
          if (result.ok) {
            console.log(`[noname-kit] preset 已重装${result.backup ? ',旧版备份到 ' + result.backup : ''}(新会话生效)`)
          }
          return json(result.ok ? 200 : 400, { ...result, preset: readPresetStatus() })
        }
        if (phoneEngine && url.pathname.startsWith('/noname-kit-api/online/')) {
          const reason = '如需联机，请使用电脑版。'
          if (req.method === 'GET' && url.pathname === '/noname-kit-api/online/status') return json(200, { phoneEngine, reason })
          return json(403, { ok: false, error: reason })
        }
        // 联机助手(🌐 联机页签)——这两条在 503 闸门之前:未配置游戏目录时
        // 用户也要能看到"先去配置"的指引;bridge 是游戏内核的轮询端点。
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/online/status') {
          // kernelStatus 出错绝不能让状态接口 500——前端会把非 200/异常响应当成
          // "未配置"显示,误导排查;降级成 unknown + 错误文本。savedDir 供前端
          // 区分「从没保存过」与「保存过但本实例是保存前启动的(需重启或重存)」。
          let kernel = null
          let kernelError = null
          let bridgePort = null
          let bridgeError = null
          if (active) {
            try { kernel = kernelStatus({ nonameDir, token: bridgeToken }) } catch (error) { kernel = { state: 'unknown' }; kernelError = error.message }
          }
          if (kernel && ['ok', 'stale'].includes(kernel.state)) {
            try { bridgePort = await heartbeat.ensure() }
            catch (error) { bridgeError = '本机心跳服务启动失败：' + (error.code || error.message) }
          }
          const snapshot = bridge.snapshot()
          const settings = readSettingsFile()
          const identity = settings.onlineIdentity
          return json(200, {
            active,
            kernel,
            kernelError,
            bridgePort,
            bridgeError,
            pluginVersion: pkg.version,
            gameVersion: active ? await (onlineGameVersion ??= readNonameVersion(nonameDir)) : '',
            kernelVersion: bundledKernelVersion(),
            runtimeStatus: kernelRuntimeStatus(kernel, snapshot),
            savedDir: settings.nonameDir || '',
            savedIdentity: typeof identity?.name === 'string' && typeof identity.avatar === 'string'
              ? { name: identity.name, avatar: identity.avatar } : null,
            bridge: snapshot,
            batchRecovery: active ? batchStatus(nonameDir) : {status:'none'},
          })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/online/bridge') {
          const body = await readBody()
          if (!body || body.token !== bridgeToken) return json(403, { error: 'bridge token mismatch' })
          return json(200, bridge.poll(body))
        }
        // 以下都需要已配置
        if (!active) return json(503, { error: 'noname-kit 未配置 nonameDir(或目录无效):请在工坊「初始化向导」里完成配置' })
        // Independent of kernel boot, MQTT, RTC and the bridge heartbeat.
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/online/batch/recover') {
          const result=recoverBatch(nonameDir)
          return json(['busy','recovery_required'].includes(result.status) ? 409 : 200, result)
        }
        if (req.method === 'POST' && ['/noname-kit-api/online/kernel/install', '/noname-kit-api/online/bridge/bind'].includes(url.pathname)) {
          // 先核实请求确实发往本机工坊。游戏连接的端口只取自独立监听器。
          const targetDir = nonameDir
          try { bridgeBaseUrl({ hostHeader: req.headers.host, localPort: req.socket?.localPort, serverPort: webCtx.webServer?.port }) }
          catch (error) { return json(400, { ok: false, error: error.message }) }
          const binding = url.pathname === '/noname-kit-api/online/bridge/bind'
          if (binding) {
            if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') return json(415, { ok: false, error: '请求必须是 application/json' })
            try { await readBody() }
            catch (error) { return json(error.statusCode || 400, { ok: false, error: '绑定请求必须是有效的 JSON' }) }
          }
          let port
          try { port = await heartbeat.ensure() }
          catch (error) { return json(503, { ok: false, error: '本机心跳服务启动失败：' + (error.code || error.message) }) }
          if (!active || targetDir !== nonameDir) return json(409, { ok: false, error: '游戏目录已切换，请核对目录后重试。' })
          const baseUrl = bridgeBaseUrl({ hostHeader: '127.0.0.1', localPort: port })
          const result = (binding ? bindKernelBridge : installKernel)({ nonameDir, baseUrl, token: bridgeToken })
          if (result.ok) rememberBridgePort(port)
          if (binding) return json(result.ok ? 200 : 400, result)
          if (result.ok) {
            console.log(`[noname-kit] 联机内核已安装到 ${result.target}(重启游戏生效)${result.backup ? `,旧版备份到 ${result.backup}` : ''}`)
          }
          return json(result.ok ? 200 : 400, { ...result, version: bundledKernelVersion() })
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/online/avatars') {
          // 头像从本机游戏目录读取，不依赖游戏运行。缓存空结果和失败以限制重扫频率。
          const ttl = avatarsCache.list && avatarsCache.list.length ? 5 * 60_000 : 30_000
          const dirChanged = avatarsCache.dir !== (nonameDir || '')
          if (dirChanged || !avatarsCache.at || Date.now() - avatarsCache.at > ttl) {
            try {
              avatarsCache.list = await listAvatars(nonameDir)
              avatarsCache.err = ''
              avatarsCache.at = Date.now()
              avatarsCache.dir = nonameDir || ''
            } catch (error) {
              avatarsCache.err = `扫描武将失败: ${error.message}`
              avatarsCache.at = Date.now()
            }
          }
          if (avatarsCache.err && !avatarsCache.list) {
            return json(200, { ok: false, avatars: [], error: avatarsCache.err })
          }
          return json(200, { ok: true, avatars: avatarsCache.list })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/online/command') {
          const body = await readBody()
          const actions = new Set(['create_room', 'join_room', 'invite_refresh', 'accept_answer', 'join_invite', 'transfer_pack', 'batch_decision', 'batch_cancel', 'batch_reload', 'batch_retry', 'batch_request', 'manifest_recheck', 'clear_quarantine', 'set_config', 'set_identity', 'restart_room', 'retry_round', 'retry_peer', 'resume_seat', 'manual_seat', 'network_settings', 'network_check', 'set_mode', 'cancel'])
          if (!actions.has(body.action)) return json(400, { ok: false, error: `未知命令: ${body.action}` })
          if (body.action === 'network_check') {
            const current = bridge.snapshot()
            if (!current.online || !current.cfg?.networkCheck || !current.delivery?.supported) return json(409, { ok: false, error: '请先启动支持联机前检测的内核' })
            try { body.args = networkCheckRequest(body.args) }
            catch (error) { return json(400, { ok: false, error: error.message }) }
            if (body.args.kind !== 'stop' && (current.state?.phase !== 'idle' || current.state.lobbyOpen)) return json(409, { ok: false, error: '请在建房或加入房间前检测' })
          }
          if (body.action === 'network_settings') {
            const current = bridge.snapshot()
            if (!current.online || !current.cfg?.network || !current.delivery?.supported) return json(409, { ok: false, error: '请先启动支持网络设置的联机内核' })
            try { body.args = networkRequest(body.args) }
            catch (error) { return json(400, { ok: false, error: error.message }) }
          }
          if (body.action === 'resume_seat' || body.action === 'manual_seat') {
            const a = body.args, manual = body.action === 'manual_seat'
            if (!a || Object.keys(a).length !== (manual ? 2 : 3) || !['peerId', 'recoveryId'].every(k => typeof a[k] === 'string' && a[k].length > 0 && a[k].length <= 160) ||
              (!manual && (typeof a.code !== 'string' || !/^NNKR1\.[A-Za-z0-9_-]{40,100000}$/.test(a.code)))) return json(400, { ok: false, error: '请选择原玩家并粘贴完整的座位恢复码或回执' })
            const pending = bridge.snapshot().state?.seatRecoveries
            if (!Array.isArray(pending) || !pending.some(r => r.mode === (manual ? 'room' : 'invite') && r.peerId === a.peerId && r.recoveryId === a.recoveryId && r.until > Date.now())) return json(409, { ok: false, error: '原座位恢复请求已失效，请刷新房间' })
          }
          if (body.action === 'retry_peer') {
            const a = body.args
            if (!a || Object.keys(a).length !== 3 || !['peerId', 'operationId', 'seatAttempt'].every(k => typeof a[k] === 'string' && a[k].length > 0 && a[k].length <= 160)) return json(400, { ok: false, error: '请从当前房间选择需要重试的玩家' })
          }
          if (body.action === 'retry_round' && body.args != null && (typeof body.args !== 'object' || Array.isArray(body.args) || Object.keys(body.args).length)) return json(400, { ok: false, error: '无效的载入重试参数' })
          if (body.action === 'batch_request') {
            const a = body.args, s = a && a.scope
            const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key))
            const bounded = value => typeof value === 'string' && value.length > 0 && value.length <= 160
            if (!exact(a, ['peerId', 'scope']) || !bounded(a.peerId) || !exact(s, ['carrierSessionId', 'partyEpoch']) || !bounded(s.carrierSessionId) || !Number.isSafeInteger(s.partyEpoch) || s.partyEpoch < 0) return json(400, { ok: false, error: '重新传输需要当前客机与会话标识' })
          }
          if (['batch_decision','batch_cancel','batch_reload','batch_retry'].includes(body.action)) {
            const a = body.args
            if (!a || !['session', 'peerSession', 'proposal'].every(k => typeof a[k] === 'string' && /^[a-f0-9]{32}$/.test(a[k])) || !/^[a-f0-9]{64}$/.test(a.digest) || (body.action === 'batch_decision' && typeof a.yes !== 'boolean')) return json(400, { ok: false, error: '补传提议标识或明确授权值无效' })
            if (['batch_cancel','batch_retry'].includes(body.action)) {
              const batches = bridge.snapshot().state?.fileBatches
              const known = Array.isArray(batches) && batches.find(f => f && ['session','peerSession','proposal','digest'].every(k => f[k] === a[k]))
              if (known && (known.fileCommitted || ['activation_pending','committed','committed_activation_required','unknown','recovery_required'].includes(known.status))) return json(409, { ok: false, code: 'BATCH_COMMITTED_OR_UNCONFIRMED', error: '文件已提交或结果待确认，不能取消文件更新或重新补传。请等待启用结果或完成恢复。' })
            }
          }
          // 旧 UI 或旧内核也不能经工坊命令恢复 legacy 补传。
          if (body.action === 'transfer_pack') return json(409, {
            ok: false, code: 'TRANSFER_PAUSED',
            error: '补传已暂停：旧协议缺少客人逐请求授权与整批完整性／回滚保障。正常联机及扩展体检仍可使用，缺包可能影响对局兼容性；安全补传协议完成前不允许 legacy 降级。',
          })
          if(body.action==='batch_cancel'||body.action==='cancel')revokeBatch(nonameDir,body.action==='batch_cancel'?body.args:null)
          if (body.action === 'set_config' && body.args?.key === 'mqttUrl') {
            const requestId = body.args.requestId
            if (requestId !== undefined && (typeof requestId !== 'string' || !requestId.length || requestId.length > 160 || /[\x00-\x1f\x7f]/.test(requestId))) return json(400, { ok: false, error: '信令地址保存请求标识无效' })
            let signalingUrl
            try { signalingUrl = normalizeSignalingUrl(body.args.value) } catch (error) { return json(400, { ok: false, error: error.message }) }
            const signaling = { mqttUrl: signalingUrl }
            const next = readSettingsFile()
            next.onlineSignaling = signaling
            try {
              writeJsonAtomicSync(settingsPath, next)
              if (readSettingsFile().onlineSignaling?.mqttUrl !== signalingUrl) throw Error('信令地址保存读回不一致')
            } catch (error) { return json(500, { ok: false, error: '信令地址未能保存到 DSH：' + error.message }) }
            savedSignaling = signaling
            body.args = { key: 'mqttUrl', value: signalingUrl, ...(requestId ? { requestId } : {}) }
          }
          if (body.action === 'set_identity') {
            const args = body.args
            if (typeof args?.name !== 'string' || typeof args.avatar !== 'string') return json(400, { ok: false, error: '请提供联机昵称和头像，使用游戏内设置时可留空。' })
            const name = args.name.trim(), avatar = args.avatar.trim()
            if (name.length > 12 || avatar.length > 24 || /[\x00-\x1f\x7f]/.test(name + avatar)) {
              return json(400, { ok: false, error: '昵称最多 12 个字符，头像武将 ID 最多 24 个字符，不能含控制字符。' })
            }
            // 先验证工坊文件，再更新心跳同步目标。保存失败时保留原设置和待发命令。
            try {
              const next = readSettingsFile()
              next.onlineIdentity = { name, avatar }
              writeJsonAtomicSync(settingsPath, next)
              const actual = readSettingsFile().onlineIdentity
              if (actual?.name !== name || actual.avatar !== avatar) throw Error('读回不一致')
            } catch (error) { return json(500, { ok: false, error: '人物标识未能保存到工坊：' + error.message }) }
            savedIdentity = { name, avatar }
            body.args = savedIdentity
          }
          const issue = bridge.dispatchIssue?.(body.action, body.args)
          if (issue) return json(409, { ok: false, error: issue })
          const cmd = bridge.pushCommand(body.action, body.args)
          return json(200, { ok: true, id: cmd.id, ...(body.action === 'set_identity' ? { savedIdentity } : {}) })
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/extension') {
          const folder = url.searchParams.get('folder') || ''
          try { return json(200, await readExtension(nonameDir, folder, { inspectLayout: true })) } catch (error) {
            return json(200, { folder, files: [], error: error.message })
          }
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/catalog') {
          if (!active) return json(503, { ok: false, readOnly: true, error: '未配置游戏目录，无法读取内容目录。' })
          const options = Object.fromEntries(['source', 'kind', 'pack'].filter(key => url.searchParams.has(key)).map(key => [key, url.searchParams.get(key)]))
          if (url.searchParams.has('includeEntries')) options.includeEntries = url.searchParams.get('includeEntries') === 'true'
          return json(200, await listCatalog(nonameDir, options))
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/catalog/read') {
          if (!active) return json(503, { ok: false, readOnly: true, error: '未配置游戏目录，无法读取内容目录。' })
          const options = Object.fromEntries(['source', 'kind', 'pack', 'file', 'entry'].filter(key => url.searchParams.has(key)).map(key => [key, url.searchParams.get(key)]))
          return json(200, await readCatalog(nonameDir, options))
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/entries') {
          // 工坊编辑目标下拉框，返回条目 ID 和定义位置。
          const folder = url.searchParams.get('folder') || ''
          const kind = url.searchParams.get('kind') || ''
          try { return json(200, await listEntries(nonameDir, folder, kind)) } catch (error) {
            return json(200, { ok: false, kind, entries: [], error: error.message })
          }
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/entry-skills') {
          // 武将与卡牌可能共用 ID。旧版界面没传类型时，仅返回全包唯一的条目。
          const folder = url.searchParams.get('folder') || ''
          const entryId = url.searchParams.get('id') || ''
          try { return json(200, await listEntrySkills(nonameDir, folder, entryId, url.searchParams.get('kind') || '')) } catch (error) {
            return json(200, { ok: false, skills: [], error: error.message })
          }
        }
        if (req.method === 'GET' && url.pathname === '/noname-kit-api/history') {
          const folder = url.searchParams.get('folder')
          if (folder) {
            const [history, backups, gameVersion] = await Promise.all([
              readHistory(nonameDir, folder), listBackups(nonameDir, folder), readNonameVersion(nonameDir),
            ])
            const { items } = historyNoteView(history, gameVersion)
            const backupEntries = backups.map(describeBackup).sort((a, b) => b.stamp.localeCompare(a.stamp))
            return json(200, { folder, history, backups, backupEntries, gameVersion, noteEntries: items })
          }
          return json(200, { extensions: await listExtensionHistories(nonameDir) })
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/history/note-confirm') {
          if (!active) return json(503, { ok: false, error: 'noname-kit 未配置 nonameDir' })
          try { return json(200, await confirmNoteVersion(nonameDir, await readBody())) }
          catch (error) { return json(400, { ok: false, error: error.message }) }
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/history/note-delete') {
          // 注意点单条删除(历史页修剪;用户手动触发)
          if (!active) return json(503, { ok: false, error: 'noname-kit 未配置 nonameDir' })
          const body = await readBody()
          try { return json(200, await deleteNote(nonameDir, body.folder, body.index, body.expected)) }
          catch (error) { return json(400, { ok: false, error: error.message }) }
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/blocks/migrate') {
          // 区块索引由工坊手动触发，逐个处理含可识别条目的 JavaScript 文件。
          if (!active) return json(503, { ok: false, error: 'noname-kit 未配置 nonameDir' })
          const body = await readBody()
          try {
            const result = await migrateExtension(nonameDir, body.folder)
            if (result.ok) {
              for (const f of result.files) {
                if (f.backup) await recordBackup(nonameDir, body.folder, f.backup)
              }
            }
            return json(result.ok ? 200 : 400, result)
          } catch (error) { return json(400, { ok: false, error: error.message }) }
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/backups/prune') {
          // 备份滚动清理(工坊历史面板按钮):包内所有 backup/ 只保留最新 3 个
          if (!active) return json(503, { ok: false, error: 'noname-kit 未配置 nonameDir' })
          const body = await readBody()
          try { return json(200, await prunePackageBackups(nonameDir, body.folder)) }
          catch (error) { return json(400, { ok: false, error: error.message }) }
        }
        if (req.method === 'POST' && url.pathname === '/noname-kit-api/rollback') {
          const body = await readBody()
          const result = await rollbackExtension(nonameDir, body.folder, body.backup)
          await recordBackup(nonameDir, body.folder, `回滚自 ${body.backup}`)
          return json(200, { ok: true, ...result })
        }
        return json(404, { error: 'not found' })
      } catch (error) {
        return json(error && error.statusCode ? error.statusCode : 500, { error: error.message })
      }
    } })
    if (active) heartbeat?.restore()
    return () => {
      heartbeat?.close()
      return unregister()
    }
  })
}
