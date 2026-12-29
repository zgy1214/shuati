const s = require('../../utils/storage')
const TYPE_LABELS = { single: '单选题', multiple: '多选题', true_false: '判断题' }

Page({
  data: { groups: [], total: 0, openId: '' },
  onShow() {
    const ids = s.get('wrongIds', [])
    const records = s.get('questionRecords', {})
    const items = getApp().globalData.questions.filter(q => ids.indexOf(q.id) >= 0).map((q, index) => ({
      id: q.id, number: q.number, question: q.question, chapter: q.chapter || '未分类', section: q.section || '',
      typeLabel: TYPE_LABELS[q.type] || '题目', answer: q.answer.join('、'),
      selected: (records[q.id] && records[q.id].selected || []).join('、'), offset: 0, wrongIndex: index
    }))
    const groupMap = {}
    const groups = []
    items.forEach(item => {
      if (!groupMap[item.chapter]) {
        groupMap[item.chapter] = { chapter: item.chapter, items: [] }
        groups.push(groupMap[item.chapter])
      }
      groupMap[item.chapter].items.push(item)
    })
    this.setData({ groups, total: items.length, openId: '' })
  },
  practice(index) { wx.navigateTo({ url: '/pages/practice/practice?mode=wrong&index=' + (index === undefined ? 0 : index) }) },
  openItem(e) {
    if (this.data.openId) { this.closeSwipe(); return }
    this.practice(Number(e.currentTarget.dataset.index))
  },
  touchStart(e) { this.swipeStartX = e.touches[0].clientX; this.swipeId = e.currentTarget.dataset.id },
  touchMove(e) {
    if (this.swipeId !== e.currentTarget.dataset.id || this.swipeStartX === undefined) return
    const distance = e.touches[0].clientX - this.swipeStartX
    this.setItemOffset(this.swipeId, Math.max(-60, Math.min(0, distance)))
  },
  touchEnd() {
    const id = this.swipeId; const item = this.data.groups.reduce((found, group) => found || group.items.find(entry => entry.id === id), null)
    if (item) this.setItemOffset(id, item.offset <= -25 ? -60 : 0)
    this.swipeStartX = undefined; this.swipeId = undefined
  },
  setItemOffset(id, offset) {
    const update = { openId: offset < 0 ? id : '' }
    this.data.groups.forEach((group, g) => group.items.forEach((item, i) => {
      const next = item.id === id ? offset : 0
      if (item.offset !== next) update['groups[' + g + '].items[' + i + '].offset'] = next
    }))
    this.setData(update)
  },
  closeSwipe() { if (this.data.openId) this.setItemOffset(this.data.openId, 0) },
  removeItem(e) {
    const id = e.currentTarget.dataset.id
    s.set('wrongIds', s.get('wrongIds', []).filter(item => item !== id))
    this.onShow()
    wx.showToast({ title: '已移出错题本', icon: 'none' })
  },
  clear() {
    wx.showModal({ title: '清空错题', content: '确定清空全部错题吗？', success: result => {
      if (result.confirm) { s.set('wrongIds', []); this.setData({ groups: [], total: 0, openId: '' }) }
    } })
  }
})
