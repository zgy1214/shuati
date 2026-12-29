const banks = [
  { id: 'anti-counterfeit-2026', name: '2026年下半年中钞信达反假考试题库', shortName: '中钞信达反假', description: '6 个章节 · 含 AI 解析' },
  { id: 'quyun-primary', name: '渠运初级题库', shortName: '渠运初级', description: '9 个章节 · 原材料标准答案' },
  { id: 'cfa-l1', name: 'CFA Level I · 1000 题', shortName: 'CFA 一级', description: '10 个科目 · 英文原题 · 中英文解析' }
]
function load(id) {
  if (id === 'cfa-l1') return require('./cfa-l1/index')
  if (id === 'quyun-primary') return require('./quyun-primary/index')
  if (id === 'anti-counterfeit-2026') return require('./index')
  throw new Error('Unknown question bank: ' + id)
}
module.exports = { banks, load, defaultId: 'anti-counterfeit-2026' }
