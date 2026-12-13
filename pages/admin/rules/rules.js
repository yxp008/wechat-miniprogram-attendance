var cloud = require('../../../utils/cloud.js')
var attendance = require('../../../utils/attendance.js')

var DEFAULT_RANGES = attendance.DEFAULT_RANGES

Page({
  data: {
    periods: [],
    ranges: DEFAULT_RANGES,
    location: null,
    locationText: '未设置打卡地点',
    radius: 200,
  },

  onLoad() {
    cloud.init()
    this.dirty = false
    this.pendingLocation = null
    this.load()
  },

  load() {
    var that = this
    cloud.call('getRule').then(function (res) {
      if (res.code !== 0) throw new Error(res.message || '读取失败')
      var rule = res.rule || {}
      that.ruleId = rule._id || ''

      // 选点结果优先于云端旧值：读取较慢时也不会把刚选的地点覆盖成"未设置"
      var location = that.pendingLocation || rule.location || null
      var data = {
        location: location,
        locationText: location ? that.formatLocation(location) : '未设置打卡地点',
      }

      // 云端规则只用于补齐页面数据，已有未保存编辑时保留本地值
      if (!that.dirty || !that.data.periods.length) {
        data.periods = rule.periods || []
        data.ranges = (rule.ranges && rule.ranges.length) ? rule.ranges : DEFAULT_RANGES
        data.radius = rule.radius || 200
      }
      that.setData(data)
    }).catch(function (err) {
      wx.showToast({ title: err.message || '读取失败', icon: 'none' })
    })
  },

  formatLocation(location) {
    if (!location) return '未设置打卡地点'
    var name = location.name || ''
    var address = location.address || ''
    if (!name && !address) return '请从地图选择地点'
    return name + (address && address !== name ? ' · ' + address : '')
  },

  onPeriodInput(e) {
    var index = parseInt(e.currentTarget.dataset.index, 10)
    var field = e.currentTarget.dataset.field
    var periods = this.data.periods.slice()
    periods[index][field] = e.detail.value
    this.dirty = true
    this.setData({ periods: periods })
  },

  onRangeInput(e) {
    var index = parseInt(e.currentTarget.dataset.index, 10)
    var field = e.currentTarget.dataset.field
    var ranges = this.data.ranges.slice()
    ranges[index][field] = e.detail.value
    this.dirty = true
    this.setData({ ranges: ranges })
  },

  onRadiusInput(e) {
    this.dirty = true
    this.setData({ radius: e.detail.value })
  },

  setMapLocation(loc, fallbackLatitude, fallbackLongitude) {
    var name = loc.name || loc.address || ''
    if (!name) {
      wx.showToast({ title: '该地点没有名称，请重新选择', icon: 'none' })
      return
    }
    var location = {
      name: name,
      address: loc.address || '',
      latitude: loc.latitude || fallbackLatitude,
      longitude: loc.longitude || fallbackLongitude,
    }
    this.dirty = true
    this.pendingLocation = location
    this.setData({
      location: location,
      locationText: this.formatLocation(location),
    })
  },

  chooseLocation() {
    var that = this
    wx.chooseLocation({
      success: function (loc) {
        that.setMapLocation(loc, loc.latitude, loc.longitude)
      },
      fail: function () {
        wx.showToast({ title: '已取消选择地点', icon: 'none' })
      },
    })
  },

  useCurrentLocation() {
    var that = this
    wx.showLoading({ title: '定位中' })
    wx.getLocation({
      type: 'gcj02',
      success: function (current) {
        wx.hideLoading()
        wx.chooseLocation({
          latitude: current.latitude,
          longitude: current.longitude,
          success: function (place) {
            that.setMapLocation(place, current.latitude, current.longitude)
          },
          fail: function () {
            wx.showToast({ title: '已取消选择地点', icon: 'none' })
          },
        })
      },
      fail: function () {
        wx.hideLoading()
        wx.showToast({ title: '获取位置失败，请检查定位权限', icon: 'none' })
      },
    })
  },

  save() {
    var that = this
    var location = this.data.location
    if (!location || !location.latitude || !location.longitude) {
      wx.showToast({ title: '请先通过地图选择打卡地点', icon: 'none' })
      return
    }
    if (!location.name) {
      wx.showToast({ title: '请通过地图选择有名称的地点', icon: 'none' })
      return
    }
    var ranges = this.data.ranges || []
    for (var i = 0; i < ranges.length; i++) {
      if (!ranges[i].start || !ranges[i].end) {
        wx.showToast({ title: '请填写完整的可打卡时段', icon: 'none' })
        return
      }
    }

    wx.showLoading({ title: '保存中' })
    cloud.call('adminSaveRule', {
      rule: {
        _id: this.ruleId,
        periods: this.data.periods,
        ranges: ranges,
        location: location,
        radius: this.data.radius,
      },
    }).then(function (res) {
      wx.hideLoading()
      if (res.code !== 0) throw new Error(res.message || '保存失败')
      that.dirty = false
      that.pendingLocation = null
      wx.showToast({ title: '规则已保存', icon: 'success' })
      wx.navigateBack()
    }).catch(function (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '保存失败', icon: 'none' })
    })
  },
})
