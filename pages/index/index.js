var cloud = require('../../utils/cloud.js')
var attendance = require('../../utils/attendance.js')

var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

function statusClass(status) {
  if (status === '迟到' || status === '早退') return 'is-warn'
  if (status === '提前' || status === '加班') return 'is-info'
  return ''
}

Page({
  data: {
    dateText: '',
    weekdayText: '',
    timeText: '',
    bound: false,
    employeeText: '',
    employeeNo: '',
    name: '',
    punches: [],
    badgeText: '未打卡',
    done: false,
    busy: false,
    durationText: '正在读取云端考勤...',
    locationText: '',
    timeRuleText: '',
    activeRuleText: '',
    showMap: false,
    mapLatitude: 39.9087,
    mapLongitude: 116.3975,
    mapScale: 15,
    mapMarkers: [],
    mapCircles: [],
    locationStatus: '正在获取当前位置...',
    locationReady: false,
  },

  onLoad() {
    cloud.init()
    this.refreshClock()
    this.timer = setInterval(() => this.refreshClock(), 1000)
  },

  onShow() {
    this.refreshStatus()
    this.getLocationOnce()
  },

  onUnload() {
    clearInterval(this.timer)
  },

  refreshClock() {
    var now = new Date()
    this.setData({
      dateText: now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日',
      weekdayText: WEEKDAYS[now.getDay()],
      timeText: attendance.formatTime(now),
    })
    if (this.data.bound && this.currentRule) this.updatePunches()
  },

  getLocationOnce() {
    var that = this
    wx.getLocation({
      type: 'gcj02',
      success: function (loc) {
        that.updateCurrentLocation(loc)
      },
      fail: function () {
        that.setData({ locationStatus: '定位失败，请检查位置权限' })
      },
    })
  },

  updateCurrentLocation(loc) {
    if (!loc || typeof loc.latitude !== 'number' || typeof loc.longitude !== 'number') return
    this.currentLocation = { latitude: loc.latitude, longitude: loc.longitude }
    this.setData({
      locationStatus: '已定位',
      locationReady: true,
    })
    this.updateCurrentMarker()
    this.frameMapOnce()
  },

  onInput(e) {
    var data = {}
    data[e.currentTarget.dataset.field] = e.detail.value
    this.setData(data)
  },

  bindEmployee() {
    var that = this
    if (!this.data.employeeNo || !this.data.name) {
      wx.showToast({ title: '请填写工号和姓名', icon: 'none' })
      return
    }
    wx.showLoading({ title: '绑定中' })
    cloud.call('bindEmployee', {
      employeeNo: this.data.employeeNo,
      name: this.data.name,
    }).then(function (res) {
      wx.hideLoading()
      if (res.code !== 0) throw new Error(res.message || '绑定失败')
      wx.showToast({ title: '绑定成功', icon: 'success' })
      that.refreshStatus()
    }).catch(function (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '绑定失败', icon: 'none' })
    })
  },

  refreshStatus() {
    var that = this
    cloud.call('today').then(function (res) {
      if (res.code !== 0) throw new Error(res.message || '云端读取失败')

      var employee = res.employee || null
      if (!employee) {
        that.setData({ bound: false, busy: false, durationText: '' })
        return
      }

      that.currentRecord = res.record || {}
      that.currentRule = res.rule || {}
      that.currentEmployee = employee
      that.mapFramed = false
      that.renderStatus()
      that.renderMap()
    }).catch(function (err) {
      that.setData({ busy: false, durationText: '云端连接失败，请在开发者工具或真机中测试' })
      wx.showToast({ title: err.message || '云端读取失败', icon: 'none' })
    })
  },

  renderStatus() {
    var record = this.currentRecord || {}
    var rule = this.currentRule || {}
    var employee = this.currentEmployee || {}
    var time = this.data.timeText || attendance.formatTime(new Date())
    var punches = this.buildPunches(record, rule, time)
    var punchedCount = 0
    punches.forEach(function (item) {
      if (item.filled) punchedCount++
    })

    var morning = attendance.formatDuration(record.morningIn, record.morningOut)
    var afternoon = attendance.formatDuration(record.afternoonIn, record.afternoonOut)
    var parts = []
    if (morning !== '--') parts.push('上午 ' + morning)
    if (afternoon !== '--') parts.push('下午 ' + afternoon)

    var durationText = '按可打卡时段先完成上班卡，再打下班卡'
    if (punchedCount === 4) {
      durationText = '今日工时 ' + attendance.getTotalDuration(record)
      if (parts.length) durationText += '（' + parts.join(' · ') + '）'
    } else if (parts.length) {
      durationText = parts.join(' · ')
    }

    var location = rule.location || null
    var locationText = location
      ? ((location.name || '打卡点') + (location.address ? '（' + location.address + '）' : '') + ' 周边 ' + (rule.radius || 200) + ' 米内')
      : '未设置打卡地点'

    var allowed = attendance.allowedTypes(rule, time)
    var activeRuleText = allowed.length
      ? ('当前可打卡：' + (allowed[0].indexOf('morning') === 0 ? '上午' : '下午'))
      : '当前不在可打卡时段'

    this.setData({
      bound: true,
      employeeText: employee.name + ' · ' + employee.employeeNo + (employee.department ? ' · ' + employee.department : ''),
      punches: punches,
      badgeText: punchedCount === 4 ? '已完成' : (punchedCount ? '进行中' : '未打卡'),
      done: punchedCount === 4,
      busy: false,
      durationText: durationText,
      locationText: locationText,
      timeRuleText: attendance.formatRanges(rule),
      activeRuleText: activeRuleText,
    })
  },

  renderMap() {
    var rule = this.currentRule || {}
    var point = rule.location
    if (!point || !point.latitude || !point.longitude) {
      this.punchPoint = null
      this.setData({ showMap: false, mapMarkers: [], mapCircles: [] })
      return
    }

    var latitude = Number(point.latitude)
    var longitude = Number(point.longitude)
    var radius = Number(rule.radius) || 200
    this.punchPoint = {
      latitude: latitude,
      longitude: longitude,
      radius: radius,
      name: point.name || '打卡点',
    }

    var that = this
    this.setData({
      showMap: true,
      mapLatitude: latitude,
      mapLongitude: longitude,
      mapScale: 15,
      mapCircles: [{
        latitude: latitude,
        longitude: longitude,
        radius: radius,
        color: '#3b74f5',
        fillColor: '#3b74f533',
        strokeWidth: 2,
      }],
    }, function () {
      that.updateCurrentMarker()
      that.frameMapOnce()
    })
  },

  buildPunchMarker() {
    var point = this.punchPoint
    if (!point) return null
    return {
      id: 1,
      latitude: point.latitude,
      longitude: point.longitude,
      iconPath: '/images/punch-marker.png',
      width: 32,
      height: 32,
      title: point.name,
      callout: {
        content: point.name + '\n有效半径 ' + point.radius + ' 米',
        color: '#ffffff',
        bgColor: '#3b74f5',
        padding: 8,
        borderRadius: 8,
        display: 'ALWAYS',
        fontSize: 12,
        textAlign: 'center',
      },
    }
  },

  updateCurrentMarker() {
    var point = this.punchPoint
    if (!point) return
    var markers = [this.buildPunchMarker()]
    if (this.currentLocation) {
      markers.push({
        id: 2,
        latitude: this.currentLocation.latitude,
        longitude: this.currentLocation.longitude,
        iconPath: '/images/current-marker.png',
        width: 28,
        height: 28,
        title: '当前位置',
        callout: {
          content: '当前位置',
          color: '#ffffff',
          bgColor: '#28a06a',
          padding: 6,
          borderRadius: 8,
          display: 'ALWAYS',
          fontSize: 12,
          textAlign: 'center',
        },
      })
    }
    this.setData({ mapMarkers: markers })
  },

  frameMapOnce() {
    if (this.mapFramed || !this.punchPoint || !this.currentLocation || !this.data.showMap) return
    var context = wx.createMapContext('attendanceMap', this)
    if (!context || !context.includePoints) return
    this.mapFramed = true
    context.includePoints({
      points: [
        { latitude: this.punchPoint.latitude, longitude: this.punchPoint.longitude },
        { latitude: this.currentLocation.latitude, longitude: this.currentLocation.longitude },
      ],
      padding: [60, 60, 60, 60],
    })
  },

  updatePunches() {
    var record = this.currentRecord || {}
    var rule = this.currentRule || {}
    var time = this.data.timeText || attendance.formatTime(new Date())
    var punches = this.buildPunches(record, rule, time)
    var punchedCount = 0
    punches.forEach(function (item) {
      if (item.filled) punchedCount++
    })
    var allowed = attendance.allowedTypes(rule, time)
    var activeRuleText = allowed.length
      ? ('当前可打卡：' + (allowed[0].indexOf('morning') === 0 ? '上午' : '下午'))
      : '当前不在可打卡时段'

    this.setData({
      punches: punches,
      badgeText: punchedCount === 4 ? '已完成' : (punchedCount ? '进行中' : '未打卡'),
      done: punchedCount === 4,
      activeRuleText: activeRuleText,
    })
  },

  buildPunches(record, rule, time) {
    var allowed = attendance.allowedTypes(rule, time)
    var periods = rule.periods || []
    return attendance.PUNCHES.map(function (item) {
      var value = record[item.key] || ''
      var status = value ? (record[item.key + 'Status'] || '正常') : '未打卡'
      var isMorning = item.key.indexOf('morning') === 0
      var isOut = item.key.indexOf('Out') >= 0
      var inKey = isMorning ? 'morningIn' : 'afternoonIn'
      var periodLabel = isMorning ? '上午' : '下午'
      var canPunch = allowed.indexOf(item.key) >= 0
      var reason = ''
      if (!canPunch) {
        reason = '仅可在' + periodLabel + '可打卡时段打卡'
      } else if (isOut && !record[inKey]) {
        reason = '请先完成' + periodLabel + '上班打卡'
      }

      var period = null
      for (var i = 0; i < periods.length; i++) {
        if (periods[i].key === item.key) {
          period = periods[i]
          break
        }
      }

      return {
        key: item.key,
        label: item.label,
        time: value || '--:--',
        statusText: status,
        statusClass: statusClass(status),
        windowText: period ? (period.start + '-' + period.end) : '',
        filled: !!value,
        allowed: canPunch && !reason,
        disabledReason: reason,
        actionText: value ? '重打' : '打卡',
      }
    })
  },

  handleClock(e) {
    if (this.data.busy) return

    var type = e.currentTarget.dataset.key
    var punch = null
    for (var i = 0; i < this.data.punches.length; i++) {
      if (this.data.punches[i].key === type) {
        punch = this.data.punches[i]
        break
      }
    }
    if (!punch) return
    if (!punch.allowed) {
      wx.showToast({ title: punch.disabledReason || '当前不可打卡', icon: 'none' })
      return
    }

    var that = this
    wx.showLoading({ title: '获取位置' })
    wx.getLocation({
      type: 'gcj02',
      success: function (location) {
        that.updateCurrentLocation(location)
        that.submitClock(type, punch.label, location)
      },
      fail: function () {
        wx.hideLoading()
        wx.showToast({ title: '需要位置权限才能打卡', icon: 'none' })
      },
    })
  },

  submitClock(type, label, location) {
    var that = this
    this.setData({ busy: true })

    cloud.call('clock', {
      type: type,
      location: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
    }).then(function (res) {
      wx.hideLoading()
      if (res.code !== 0) throw new Error(res.message || '打卡失败')
      wx.showToast({ title: label + ' ' + (res.status || '正常'), icon: 'success' })
      that.refreshStatus()
    }).catch(function (err) {
      wx.hideLoading()
      that.setData({ busy: false })
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' })
    })
  },
})
