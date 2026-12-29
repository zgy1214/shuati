// Expand only the active language on the visible question.
const formulas = require('../data/cfa-l1/formulas')

function unpack(span) {
  if (typeof span === 'string') return { type: 'text', text: span }
  return {
    name: 'span', attrs: { class: span[0], style: span[1] },
    children: span[2].map(unpack)
  }
}

function blocks(paragraphs) {
  return paragraphs.map((line, index) => ({
    index,
    display: !!line.display,
    compact: !!line.compact,
    nodes: line.parts.map(part => unpack(typeof part === 'number' ? formulas[part] : part))
  }))
}

module.exports = function buildSolution(question, language) {
  const english = language === 'en'
  const rows = question.solutions[language].map((paragraphs, i) => {
    const { key, textZh } = question.options[i]
    const correct = question.answer.indexOf(key) >= 0
    const verdict = english ? (correct ? 'Correct' : 'Incorrect') : (correct ? '正确' : '错误')
    const lines = blocks(paragraphs)
    if (!english && textZh) return { key, correct, lines, option: textZh, verdict }
    lines[0].nodes.unshift({
      name: 'strong',
      attrs: { style: 'color:' + (correct ? '#13754b' : '#334155') + ';font-weight:600' },
      children: [{ type: 'text', text: key + '. ' + verdict + (english ? ' ' : '。') }]
    })
    return { key, correct, lines }
  })
  return { rows, note: !english && question.supplement ? blocks(question.supplement) : [] }
}
