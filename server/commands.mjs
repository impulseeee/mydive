// Deliberately parse an entire, single user utterance. Never scan model output,
// screenshots, chat history, attachments or tool results for commands.
const catalog = [
  [
    'browser',
    '默认浏览器',
    [
      '浏览器',
      '默认浏览器',
      '系统浏览器',
      '系统默认浏览器',
      '网页浏览器',
      '网络浏览器',
      'browser',
      'defaultbrowser',
      'webbrowser',
    ],
  ],
  ['safari', 'Safari', ['safari', 'safari浏览器', '苹果浏览器', 'safaribrowser']],
  [
    'chrome',
    'Google Chrome',
    [
      'chrome',
      '谷歌',
      '谷歌浏览器',
      'googlechrome',
      'chrome浏览器',
      '谷歌chrome',
      'googlechrome浏览器',
      'chromebrowser',
    ],
  ],
  [
    'edge',
    'Microsoft Edge',
    ['edge', 'edge浏览器', '微软edge', '微软浏览器', 'microsoftedge', 'edgebrowser'],
  ],
  ['firefox', 'Firefox', ['firefox', '火狐', '火狐浏览器', 'firefox浏览器', 'firefoxbrowser']],
  ['calculator', '计算器', ['计算器', '计算器应用', 'calculator']],
  [
    'files',
    '文件管理器',
    [
      '访达',
      'finder',
      '文件管理器',
      '资源管理器',
      '文件资源管理器',
      'explorer',
      'fileexplorer',
      'filemanager',
    ],
  ],
  ['editor', '文本编辑器', ['文本编辑', '文本编辑器', '记事本', 'notepad', 'textedit', 'texteditor']],
  ['notes', '备忘录', ['备忘录', 'notes']],
  ['calendar', '日历', ['日历', 'calendar']],
  ['wechat', '微信', ['微信', '微信电脑版', 'wechat', 'weixin']],
  ['qq', 'QQ', ['qq', '腾讯qq']],
  ['vscode', 'Visual Studio Code', ['vscode', 'visualstudiocode']],
  ['word', 'Microsoft Word', ['word', '微软word', 'microsoftword']],
  ['excel', 'Microsoft Excel', ['excel', '微软excel', 'microsoftexcel']],
  ['powerpoint', 'Microsoft PowerPoint', ['ppt', 'powerpoint', '微软powerpoint', 'microsoftpowerpoint']],
  ['settings', '系统设置', ['系统设置', '系统偏好设置', 'systemsettings']],
]
const aliases = new Map()
for (const [key, label, names] of catalog) {
  const command = Object.freeze({ key, label })
  for (const name of names) aliases.set(name, command)
}

export function parseLaunch(raw) {
  if (typeof raw !== 'string' || raw.length > 96 || /[\r\n\t]/.test(raw)) return
  const line = raw
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[。.!！~～]+$/u, '')
    .trim()
  const request = line
    .replace(/ +/g, '')
    .replace(
      /^(?:aeris[,、]?)?(?:请|麻烦)?(?:你)?(?:帮我|给我|替我|为我)?(?:直接|马上|立刻|立即|快速)?/u,
      '',
    )
  const chinese =
    request.match(
      /^(?:打开|启动|开启)(?:一下|一个|个|下)?(?:我的)?([a-z\u3400-\u9fff]+?)(?:吧|一下)?$/u,
    ) ?? request.match(/^把(?:我的)?([a-z\u3400-\u9fff]+?)(?:打开|启动)(?:吧|一下)?$/u)
  const english = line.match(
    /^(?:aeris,? +)?(?:please +)?(?:open|launch|start) +(?:the |my )?([a-z ]+?)(?:,? +please)?$/,
  )
  const name = (chinese || english)?.[1]?.replace(/ +/g, '')
  return name ? aliases.get(name) : undefined
}
