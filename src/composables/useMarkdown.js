import { ref, computed } from 'vue'
import { marked } from 'marked'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import hljs from 'highlight.js/lib/core'
import cLang from 'highlight.js/lib/languages/c'
import cppLang from 'highlight.js/lib/languages/cpp'
import jsLang from 'highlight.js/lib/languages/javascript'
import pyLang from 'highlight.js/lib/languages/python'
import bashLang from 'highlight.js/lib/languages/bash'

hljs.registerLanguage('c', cLang)
hljs.registerLanguage('cpp', cppLang)
hljs.registerLanguage('cc', cppLang)
hljs.registerLanguage('javascript', jsLang)
hljs.registerLanguage('js', jsLang)
hljs.registerLanguage('python', pyLang)
hljs.registerLanguage('bash', bashLang)
hljs.registerLanguage('sh', bashLang)

marked.setOptions({ breaks: true, gfm: true })

// ── 行内/块级 LaTeX 渲染（$...$ / $$...$$）──
const inlineMath = {
  name: 'inlineMath',
  level: 'inline',
  start(src) { return src.indexOf('$') },
  tokenizer(src) {
    const match = /^\$([^$\n]+?)\$/.exec(src)
    if (match) return { type: 'inlineMath', raw: match[0], text: match[1] }
  },
  renderer(token) {
    try { return katex.renderToString(token.text, { throwOnError: false }) }
    catch { return token.raw }
  },
}

const blockMath = {
  name: 'blockMath',
  level: 'block',
  start(src) { return src.indexOf('$$') },
  tokenizer(src) {
    const match = /^\$\$([\s\S]+?)\$\$/.exec(src)
    if (match) return { type: 'blockMath', raw: match[0], text: match[1].trim() }
  },
  renderer(token) {
    try { return katex.renderToString(token.text, { displayMode: true, throwOnError: false }) }
    catch { return token.raw }
  },
}

marked.use({ extensions: [inlineMath, blockMath] })

// ── 代码块语法高亮（配色见 style.css 的 .hljs-*，VS Code Dark Modern 风格）──
marked.use({
  renderer: {
    code({ text, lang }) {
      const language = (lang || '').trim().split(/\s+/)[0].toLowerCase()
      if (language && hljs.getLanguage(language)) {
        try {
          const highlighted = hljs.highlight(text, { language }).value
          return `<pre><code class="hljs language-${language}">${highlighted}</code></pre>\n`
        } catch (e) { /* 高亮失败则走下方纯文本 */ }
      }
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
      return `<pre><code>${escaped}</code></pre>\n`
    },
  },
})

// ── 预处理 ──
// 1) ==高亮== → <mark>
// 2) 图片后紧跟列表/引用（无空行）→ 补空行，让 `- ` / `> ` 正常渲染
// 3) 分割线 `---`（3 个以上连字符）→ 显式 <hr>，避免被识别为 Setext 标题
function preprocess(md) {
  let processed = md.replace(/==(.+?)==/g, '<mark>$1</mark>')

  const lines = processed.split('\n')
  const out = []
  let dedent = false // 顶部引用块之后的制表符缩进内容需要取消缩进（避免变成代码块）

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    const next = lines[i + 1]
    const nextHasContent = next !== undefined && next.trim() !== ''

    // 分割线 → <hr>（块级 HTML，后面需空行，否则会吞掉后续 markdown）
    if (/^-{3,}\s*$/.test(line)) {
      out.push('<hr>')
      dedent = false
      if (nextHasContent) out.push('')
      continue
    }

    // 引用块后紧跟制表符/4空格缩进的列表 → 取消缩进，与上方引用对齐
    if (dedent && /^(?:\t+| {4,})/.test(line)) {
      line = line.replace(/^(?:\t+| {4,})/, '')
    } else if (!/^(?:\t+| {4,})/.test(line)) {
      dedent = false
    }

    out.push(line)

    // <img> 等块级 HTML 独占一行时，后面补空行，否则会吞掉后续标题/列表/正文
    if (nextHasContent && /^\s*<img\b[^>]*>\s*$/.test(line)) {
      out.push('')
    }
    // markdown 图片后紧跟列表/引用 → 补空行
    else if (nextHasContent && /^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) {
      if (/^\s*(?:[-*+]|\d+\.|>)\s+/.test(next)) out.push('')
    }

    // 顶部引用块 `>` 之后进入取消缩进模式
    if (/^>/.test(line)) dedent = true
  }
  return out.join('\n')
}

// 给 h2/h3 标题加 id，供「标题目录」锚点跳转
function addHeadingIds(html) {
  let i = 0
  return html.replace(/<h([23])\b([^>]*)>/g, (m, lvl, attrs) => `<h${lvl} id="sub-${i++}"${attrs}>`)
}

// 从正文提取二、三级标题（## / ###），id 与 addHeadingIds 顺序一致
function extractSubHeadings(body) {
  const sub = []
  const re = /^(#{2,3})\s+(.+)$/gm
  for (const m of body.matchAll(re)) {
    sub.push({
      id: `sub-${sub.length}`,
      level: m[1].length,
      text: m[2].trim().replace(/==(.+?)==/g, '$1'),
    })
  }
  return sub
}

function renderMarkdown(md) {
  return addHeadingIds(marked.parse(preprocess(md)))
}

// 按该笔记最浅的标题层级拆成多节：有 `#` 用 h1，否则 `##`，再否则 `###`；没有标题则整篇一节。
function splitSections(raw) {
  let level = 0
  for (const l of [1, 2, 3]) {
    if (new RegExp(`^#{${l}}\\s`, 'm').test(raw)) { level = l; break }
  }
  if (!level) {
    return [{ id: 's0', title: '', raw, html: renderMarkdown(raw), subHeadings: extractSubHeadings(raw) }]
  }
  const re = new RegExp(`^(#{${level}})\\s+(.+)$`, 'gm')
  const matches = [...raw.matchAll(re)]
  return matches.map((m, i) => {
    const start = m.index + m[0].length
    const end = i + 1 < matches.length ? matches[i + 1].index : raw.length
    const body = raw.slice(start, end).trim()
    return { id: `s${i}`, title: m[2].trim(), raw: body, html: renderMarkdown(body), subHeadings: extractSubHeadings(body) }
  })
}

// ── 全局搜索索引 ──
// 将每篇笔记按 h2/h3 标题拆成「块」，每个块记录所在节、标题 id（用于跳转）与原始文本
function buildSearchBlocks(post) {
  const blocks = []
  const headingRe = /^(#{2,3})\s+(.+)$/gm
  const clean = (t) => (t || '').replace(/==(.+?)==/g, '$1').trim()
  let cumulative = 0 // 跨节累计的 h2/h3 数，用于「整篇渲染」时的 sub-N id

  post.sections.forEach((section, si) => {
    const matches = [...section.raw.matchAll(headingRe)]
    const lead = matches.length ? section.raw.slice(0, matches[0].index).trim() : section.raw.trim()

    const add = (text, headingText, sectionId, fullId, level) => {
      if (!text || !text.trim()) return
      blocks.push({
        postId: post.id,
        postTitle: post.title,
        sectionIndex: si,
        sectionTitle: clean(section.title),
        headingText,
        headingId: sectionId,
        fullHeadingId: fullId,
        level,
        text,
      })
    }

    if (lead) add(lead, clean(section.title), null, null, 2)
    matches.forEach((m, mi) => {
      const start = m.index + m[0].length
      const end = mi + 1 < matches.length ? matches[mi + 1].index : section.raw.length
      add(section.raw.slice(start, end), clean(m[2]), `sub-${mi}`, `sub-${cumulative + mi}`, m[1].length)
    })
    cumulative += matches.length
  })

  return blocks
}

// 生成带高亮标记的上下文片段
function makeSnippet(text, idx, qlen) {
  const win = 26
  const start = Math.max(0, idx - win)
  const end = Math.min(text.length, idx + qlen + win)
  const clean = (s) => s.replace(/\s+/g, ' ').replace(/<[^>]+>/g, '').replace(/==/g, '').replace(/\*\*/g, '').replace(/`/g, '')
  const prefix = clean(text.slice(start, idx))
  const match = clean(text.slice(idx, idx + qlen))
  const suffix = clean(text.slice(idx + qlen, end))
  return `${start > 0 ? '…' : ''}${prefix}<mark>${match}</mark>${suffix}${end < text.length ? '…' : ''}`
}

export function useMarkdown(globPattern) {
  const posts = ref([])
  const loading = ref(true)
  const activeId = ref(null)
  let searchBlocks = []

  function loadPosts() {
    try {
      const modules = import.meta.glob('/src/content/**/*.md', { query: '?raw', import: 'default', eager: true })
      const basePrefix = globPattern.replace(/\/\*$/, '')
      const results = []
      for (const [path, content] of Object.entries(modules)) {
        if (!path.startsWith(basePrefix)) continue
        const rel = path.replace(basePrefix, '').replace(/^\//, '')
        const parts = rel.split('/')
        const filename = parts.pop().replace('.md', '')
        const category = parts.length > 0 ? parts.join('/') : ''
        results.push({
          id: path,
          title: filename,
          category,
          html: renderMarkdown(content),
          sections: splitSections(content),
        })
      }
      posts.value = results.sort((a, b) => {
        if (a.category !== b.category) return a.category.localeCompare(b.category)
        return a.title.localeCompare(b.title)
      })
      searchBlocks = results.flatMap(buildSearchBlocks)
    } catch (e) {
      console.error('Failed to load markdown files:', e)
    }
    loading.value = false
  }

  loadPosts()

  const activePost = computed(() =>
    posts.value.find((p) => p.id === activeId.value) || posts.value[0]
  )

  const categories = computed(() => {
    const map = new Map()
    for (const post of posts.value) {
      const cat = post.category || '未分类'
      if (!map.has(cat)) map.set(cat, [])
      map.get(cat).push(post)
    }
    const entries = [...map.entries()].sort((a, b) => {
      if (a[0] === '未分类') return 1
      if (b[0] === '未分类') return -1
      return a[0].localeCompare(b[0])
    })
    return entries
  })

  function globalSearch(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const out = []
    for (const block of searchBlocks) {
      const lower = block.text.toLowerCase()
      let idx = lower.indexOf(q)
      if (idx === -1) continue
      const snippets = []
      while (idx !== -1 && snippets.length < 3) {
        snippets.push(makeSnippet(block.text, idx, q.length))
        idx = lower.indexOf(q, idx + q.length)
      }
      out.push({
        postId: block.postId,
        postTitle: block.postTitle,
        sectionIndex: block.sectionIndex,
        sectionTitle: block.sectionTitle,
        headingText: block.headingText,
        headingId: block.headingId,
        fullHeadingId: block.fullHeadingId,
        level: block.level,
        snippets,
      })
    }
    return out
  }

  function selectPost(id) {
    activeId.value = id
  }

  return { posts, loading, activePost, categories, globalSearch, selectPost }
}
