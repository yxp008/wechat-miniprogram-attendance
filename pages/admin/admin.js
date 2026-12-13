var cloud = require('../../utils/cloud.js')
var attendance = require('../../utils/attendance.js')

var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

function withStatus(timeText, status) {
  return timeText + (status ? ' ' + status : '')
}

function slotText(time, status) {
  return withStatus(time || '--:--', status || (time ? '正常' : ''))
}

Page({
  data: {
    isAdmin: false,
    openid: '',
    totalRecords: 0,
    todayRecords: 0,
    userCount: 0,
    records: [],
  },

  onLoad() {
    cloud.init()
  },

  onShow() {
    this.load()
  },

  goEmployees() {
    wx.navigateTo({ url: '/pages/admin/employees/employees' })
  },

  goRules() {
    wx.navigateTo({ url: '/pages/admin/rules/rules' })
  },

  load() {
    var that = this
    cloud.call('adminList').then(function (res) {
      if (res.code === 1 && res.isAdmin === false) {
        that.setData({ isAdmin: false, openid: res.openid || '', records: [] })
        return
      }
      if (res.code !== 0) throw new Error(res.message || '读取失败')

      var today = attendance.formatDate(new Date())
      var todayCount = 0
      var users = {}
      var employeeMap = {}
      ;(res.employees || []).forEach(function (employee) {
        if (employee.openid) employeeMap[employee.openid] = employee
      })

      var records = (res.records || []).map(function (item) {
        if (item.date === today) todayCount++
        if (item._openid) users[item._openid] = true

        var employee = employeeMap[item._openid]
        var userText = item.employeeName
          ? (item.employeeName + ' · ' + (item.employeeNo || ''))
          : (employee ? (employee.name + ' · ' + employee.employeeNo) : ('用户 ' + (item._openid || '').slice(-6)))

        return {
          _id: item._id,
          date: item.date,
          weekday: WEEKDAYS[new Date(item.date.replace(/-/g, '/')).getDay()],
          user: userText,
          morningText: slotText(item.morningIn, item.morningInStatus) + ' → ' + slotText(item.morningOut, item.morningOutStatus),
          afternoonText: slotText(item.afternoonIn, item.afternoonInStatus) + ' → ' + slotText(item.afternoonOut, item.afternoonOutStatus),
          durationText: attendance.getTotalDuration(item),
        }
      })

      that.setData({
        isAdmin: true,
        openid: res.openid || '',
        totalRecords: records.length,
        todayRecords: todayCount,
        userCount: Object.keys(users).length,
        records: records,
      })
    }).catch(function (err) {
      wx.showToast({ title: err.message || '云端读取失败', icon: 'none' })
    })
  },

  initAdmin() {
    var that = this
    wx.showLoading({ title: '设置中' })
    cloud.call('adminInit').then(function (res) {
      wx.hideLoading()
      if (res.code !== 0) throw new Error(res.message || '设置失败')
      wx.showToast({ title: '已设为管理员', icon: 'success' })
      that.load()
    }).catch(function (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '设置失败', icon: 'none' })
    })
  },
})
