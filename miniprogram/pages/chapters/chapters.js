const s = require('../../utils/storage')
Page({
  data: { chapters: [] },
  onShow() {
    const all = getApp().globalData.questions
    const records = s.get('questionRecords', {})
    const groups = {}
    all.forEach(q => {
      const name = q.chapter || '未分类'
      if (!groups[name]) groups[name] = []
      groups[name].push(q)
    })
    const chapters = Object.keys(groups).map(name => {
      const qs = groups[name]
      const done = qs.filter(q => records[q.id] && records[q.id].submitted).length
      const correct = qs.filter(q => records[q.id] && records[q.id].correct).length
      return {
        name, total: qs.length, done,
        accuracy: done ? Math.round(correct / done * 100) : 0,
        progress: qs.length ? Math.round(done / qs.length * 100) : 0
      }
    })
    this.setData({ chapters })
  },
  open(e) {
    const name = this.data.chapters[e.currentTarget.dataset.index].name
    wx.navigateTo({ url: '/pages/practice/practice?mode=chapter&chapter=' + encodeURIComponent(name) })
  }
})
