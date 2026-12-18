// These patterns are used on both sides of the desktop boundary. Only the
// current user's complete utterance is parsed. No input is ever a shell command.
const actions = new Map()
function keys(key, label, names, modifiers = []) {
  const action = Object.freeze({ kind: 'key', key, label, modifiers: Object.freeze(modifiers) })
  for (const name of names.split('|')) actions.set(name, action)
}
keys('enter', '回车', '回车|回车键|enter|return|确认键')
keys('escape', 'Esc', 'esc|escape|退出键|取消键')
keys('tab', 'Tab', 'tab|制表键|制表符')
keys('space', '空格', '空格|空格键|space')
keys('backspace', '退格', '退格|退格键|backspace')
keys('up', '向上键', '向上键|上方向键|方向上|up')
keys('down', '向下键', '向下键|下方向键|方向下|down')
keys('left', '向左键', '向左键|左方向键|方向左|left')
keys('right', '向右键', '向右键|右方向键|方向右|right')
keys('pageup', '向上翻页', '向上翻页|上翻一页|往上翻一页|向上翻一页|上一页|pageup')
keys('pagedown', '向下翻页', '向下翻页|下翻一页|往下翻一页|向下翻一页|下一页|pagedown')
keys('a', '全选', '全选|全部选中|选中全部|selectall', ['primary'])
keys('c', '复制', '复制|复制选中内容|复制选中的内容|复制选中文字|copy', ['primary'])
keys('v', '粘贴', '粘贴|粘贴一下|粘贴剪贴板内容|paste', ['primary'])
keys('z', '撤销', '撤销|撤销上一步|undo', ['primary'])
keys('s', '保存', '保存|保存文件|保存文档|save', ['primary'])
keys('f', '查找', '查找|打开查找|页内查找|find', ['primary'])
keys('r', '刷新', '刷新|刷新页面|刷新网页|重新加载页面|refresh|reload', ['primary'])
keys('l', '选中地址栏', '选中地址栏|聚焦地址栏|打开地址栏|定位到地址栏|focusaddressbar', ['primary'])
keys(
  't',
  '新建标签页',
  '打开新标签页|新建标签页|新建一个标签页|打开新标签|新开标签页|newtab|openanewtab',
  ['primary'],
)
keys('tab', '切换到下一个标签页', '切换到下一个标签页|下一个标签页|nexttab', ['control'])
keys('tab', '切换到上一个标签页', '切换到上一个标签页|上一个标签页|previoustab', ['control', 'shift'])
keys('left', '浏览器后退', '后退|浏览器后退|返回上一页|回到上一页|goback', ['navigation'])
keys('right', '浏览器前进', '前进|浏览器前进|goforward', ['navigation'])
keys(
  'home',
  '回到顶部',
  '回到顶部|滚到顶部|滚动到顶部|回到最上面|回到页面顶部|返回顶部|滑到顶部|scrolltotop|home',
  ['boundary'],
)
keys(
  'end',
  '滚到底部',
  '滚到底部|滚动到底部|滚到最下面|滚到页面底部|滑到底部|滑到最下面|scrolltobottom|end',
  ['boundary'],
)
const primaryKeys = new Map(
  [...actions.values()].filter((a) => a.modifiers.includes('primary')).map((a) => [a.key, a]),
)

const sites = new Map([
  ['百度', 'www.baidu.com'],
  ['baidu', 'www.baidu.com'],
  ['百度首页', 'www.baidu.com'],
  ['必应', 'www.bing.com'],
  ['bing', 'www.bing.com'],
  ['谷歌搜索', 'www.google.com'],
  ['google', 'www.google.com'],
  ['github', 'github.com'],
  ['哔哩哔哩', 'www.bilibili.com'],
  ['b站', 'www.bilibili.com'],
  ['bilibili', 'www.bilibili.com'],
  ['知乎', 'www.zhihu.com'],
  ['微博', 'weibo.com'],
  ['淘宝', 'www.taobao.com'],
  ['京东', 'www.jd.com'],
  ['小红书', 'www.xiaohongshu.com'],
  ['youtube', 'www.youtube.com'],
  ['chatgpt', 'chatgpt.com'],
  ['deepseek', 'chat.deepseek.com'],
])
const engines = {
  百度: ['百度', 'https://www.baidu.com/s?wd='],
  谷歌: ['Google', 'https://www.google.com/search?q='],
  必应: ['必应', 'https://www.bing.com/search?q='],
}
const polite =
  /^(?:aeris[，,、:：]?\s*)?(?:请|麻烦)?(?:你)?(?:帮我|给我|替我|为我)?\s*(?:直接|马上|立刻|立即|快速)?\s*(?:please\s+)?/iu
const endings = /[。.!！~～]+$/u
function unquote(input) {
  const pairs = { '「': '」', '“': '”', '"': '"', "'": "'", '『': '』' }
  const text = input.trim()
  const outside = text.replace(endings, '').trim()
  return outside.length > 1 && pairs[outside[0]] === outside.at(-1) ? outside.slice(1, -1) : text
}
function urlFor(value) {
  if (sites.has(value.toLowerCase())) value = sites.get(value.toLowerCase())
  if (
    /\.(?:exe|cmd|bat|lnk|dll|ps1|msi|app|pkg|dmg|sh|vbs|zip)(?:$|[?#/])/i.test(value) &&
    !/^https?:\/\//i.test(value)
  )
    return
  if (
    !/^(?:https?:\/\/)?(?:[a-z0-9][\w-]*\.)+[a-z]{2,63}(?::\d{1,5})?(?:[/?#][^\s"'<>\\]*)?$/i.test(value)
  )
    return
  try {
    const parsed = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value)
    if (parsed.username || parsed.password || parsed.href.length > 2000) return
    return parsed
  } catch {}
}

export function parseDirect(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 2048 || /[\x00-\x1f\x7f]/.test(raw)) return
  const input = raw.trim().replace(polite, '')
  if (
    /(?:吗|行不行|可不可以|好不好)[？?。.]?$/u.test(input) ||
    /(?:请勿操作|不要执行|不要操作|仅供参考)/u.test(input)
  )
    return
  const literal = input.match(
    /^(?:输入(?:文字|文本|内容)?|键入|打字|type\s+|enter text\s+)\s*[:：]?\s*(.+)$/iu,
  )
  if (literal) {
    const text = unquote(literal[1])
    if (!text || text.length > 2000 || /^(?:框|法|密码|口令|验证码|什么|怎么|示例)/.test(text)) return
    if (
      text === literal[1] &&
      /(?:然后|接着|并且|再按|并按|并点击|并发送|之后|如何|该怎么|可以吗|吗[？?。]?$|[?？]$|后按|后点|别输入| and (?:press|click|type) | then )/i.test(
        text,
      )
    )
      return
    return { kind: 'type', text, label: '输入文字' }
  }
  const line = input.normalize('NFKC').replace(endings, '').trim()
  if (
    !line ||
    /[?？]$/u.test(line) ||
    /^(?:别|不要|不许|禁止|取消(?!键)|停止|如何|怎么|能否|解释|搜索引擎|搜索框|搜索栏)/.test(line)
  )
    return
  const simple = line
    .toLowerCase()
    .replace(/\s/g, '')
    .replace(/(?:一下|吧)$/, '')
  const bare = simple.replace(/^(?:按一下|按下|按|敲一下|敲|press)/, '')
  const combo = bare.match(/^(?:快捷键)?(?:ctrl|control|command|cmd|⌘)(?:\+|加)?([acvzsfrlt])$/)
  const key = (combo && primaryKeys.get(combo[1])) || actions.get(bare) || actions.get(simple)
  if (key) return key
  const pair = simple.match(/^(?:全选|选中全部|全部选中)[,、]?(?:并且|然后|后|并|再)?(复制|粘贴)$/)
  if (pair)
    return {
      kind: 'pair',
      first: actions.get('全选'),
      second: actions.get(pair[1]),
      label: '全选并' + pair[1],
    }
  const scroll = simple.match(
    /^(?:(?:页面|网页|屏幕)?(?:往|向)?(上|下)(?:滑动|滑|滚动|滚|翻|拉)(?:一点|一些|一段)?|(?:滚动|滚|滑动|滑)到?(上|下)(?:一点)?|scroll(up|down))$/,
  )
  if (scroll) {
    const up = ['上', 'up'].includes(scroll[1] || scroll[2] || scroll[3])
    return { kind: 'scroll', direction: up ? 'up' : 'down', label: up ? '向上滚动' : '向下滚动' }
  }
  const point = simple.match(
    /^(双击|单击|点击|点一下|左键单击|click|doubleclick)(?:鼠标左键|当前位置|鼠标当前位置|鼠标位置|这里|一下|屏幕中央|屏幕中心|屏幕中间)?$/,
  )
  const xy = simple.match(
    /^(双击|单击|点击|click|doubleclick)(?:坐标|位置)?\(?(\d{1,5})[,、](\d{1,5})\)?$/,
  )
  if (point || xy) {
    const double = ['双击', 'doubleclick'].includes((point || xy)[1])
    const position = xy ? 'pixels' : /屏幕/.test(simple) ? 'center' : 'pointer'
    return {
      kind: 'click',
      double,
      position,
      ...(xy ? { x: +xy[2], y: +xy[3] } : {}),
      label: double ? '双击' : '点击',
    }
  }
  const search =
    line.match(
      /^(?:打开(?:默认)?浏览器[,、]?(?:然后|并|再|帮我)?|(?:在|用|使用|通过|让)(?:默认)?浏览器(?:里|中)?)?(?:(?:打开|在|用|使用|通过)?(百度|谷歌|必应|baidu|google|bing)(?:一下|浏览器)?[,、]?(?:然后|并|再)?)?(?:搜索一下|搜索|搜一下|搜一搜|查找网页|搜|search(?: for)?\s+)\s*[:：]?\s*(.+)$/iu,
    ) || line.match(/^(百度|谷歌|必应)一下\s*[:：]?\s*(.+)$/u)
  if (search) {
    const query = unquote(search[2])
    if (!query || query.length > 500 || /(?:然后|并且|接着|并点击|并打开)/.test(query)) return
    const engine =
      { baidu: '百度', bing: '必应', google: '谷歌' }[search[1]?.toLowerCase()] ||
      search[1] ||
      (/^search/i.test(line) ? '必应' : '百度')
    const [label, base] = engines[engine]
    const url = base + encodeURIComponent(query.toWellFormed())
    if (url.length <= 2000) return { kind: 'web', url, label: label + '搜索' }
    return
  }
  const visit = line.match(
    /^(?:打开(?:默认)?浏览器[,、]?(?:然后|并|再)?|用(?:默认)?浏览器)?(?:打开|访问|前往|进入|open\s+|go to\s+)\s*(?:网站|网页|网址)?\s*[:：]?\s*(.+)$/iu,
  )
  if (visit) {
    const url = urlFor(unquote(visit[1]).replace(/^www。/, 'www.'))
    if (url) return { kind: 'web', url: url.href, label: url.hostname }
  }
  const label = line.match(/^(双击|单击|点击|点一下|click\s+|double click\s+)\s*(?:一下)?\s*(.{1,40})$/iu)
  if (label) {
    const target = unquote(label[2].replace(/(?:这个按钮|按钮)$/, '')).trim()
    if (
      !target ||
      /^(?:坐标|位置|鼠标|左上|右上|左下|右下|第[一二三四五六七八九十\d]|屏幕)/.test(target) ||
      /(?:然后|并|再|接着|怎么|什么|哪里|图标|的按钮|[，,、;；/\\<>])/u.test(target)
    )
      return
    return {
      kind: 'target',
      target,
      double: /^双击|^double/i.test(label[1]),
      label: '点击「' + target + '」',
    }
  }
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(line)) return
  const arithmetic = line
    .replace(/^(?:请)?(?:帮我)?(?:计算一下|算一下|计算|算算|calculate\s+)\s*[:：]?\s*/iu, '')
    .replace(/(?:等于多少|是多少|=)$/u, '')
    .replace(/加上?/g, '+')
    .replace(/减去?/g, '-')
    .replace(/乘以?/g, '*')
    .replace(/除以/g, '/')
  if (
    arithmetic.length <= 160 &&
    /^[\d.\s()+*/×÷−-]+$/u.test(arithmetic) &&
    /[\d)]\s*[+*/×÷−-]\s*[(+\d.−-]/u.test(arithmetic)
  )
    return { kind: 'math', expression: arithmetic, label: '计算' }
}

// Only a fresh imperative can enable hands-off model tools. A request for
// instructions or an analysis of content does not authorize acting on it.
export function isOperation(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 4000 || /[\r\n\x00]/.test(raw)) return false
  const s = raw.trim().replace(polite, '').normalize('NFKC').trim()
  if (
    !s ||
    /^(?:不要|请勿|别|禁止|取消|停止|不必|无需|不需要|如何|怎么|为什么|告诉我|解释|教我|介绍|模拟|假设|能否|不要执行|do not\b|don't\b|how\b|what\b|why\b)/iu.test(
      s,
    )
  )
    return false
  if (
    /(?:[?？]$|吗[。.]?$|不要执行|只(?:告诉|解释|说明|分析|返回|看看)|先不要操作|无需操作|不要操作|仅供参考|<文件内容|<屏幕文字|怎么(?:办|用|操作)|为什么|是(?:什么|否)|有什么|的意思|会怎样|的原理|^(?:输入法|输入框|搜索引擎|搜索框|搜索栏|用户|点击率))/u.test(
      s,
    )
  )
    return false
  return /^(?:在|把|将|请|使用|用|通过|调用|执行|操作|启动|打开|进入|跳转|访问|前往|切换|选择|选中|选取|点|双击|单击|按|输入|键入|填|写入|复制|粘贴|全选|查找|找出|找到|搜索|搜|查询|查一下|获取|读取|计算|算一下|统计|新建|创建|添加|修改|编辑|移动|拖动|上滑|下滑|滑动|滚动|向|往|翻页|关闭|刷新|返回|保存|导出|导入|提取|展开|收起|播放|暂停|放大|缩小|处理|上传|下载|发送|提交|安排|设置|调整|设为|完成|运行|(?:open|click|double click|scroll|press|type|enter|search|use|select|fill|write|create|read|get|do|run|call|find|calculate|copy|paste|move|switch|save|action)\b)/iu.test(
    s,
  )
}
