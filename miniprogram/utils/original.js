module.exports = (code, count) => ({
  data: { src: '', zoom: false },
  onLoad(options) {
    const n = Number(options.n)
    if (Number.isInteger(n) && n > 0 && n <= count) {
      this.setData({ src: '/original/' + code + '/' + n + '.png' })
      wx.setNavigationBarTitle({ title: '英文原页 · 第 ' + n + ' 题' })
    }
  },
  toggleZoom() { this.setData({ zoom: !this.data.zoom }) }
})
