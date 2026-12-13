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
    employeeText: '',
    records: [],
    monthDays: 0,
    totalDays: 0,
  },

  onLoad() {
    cloud.init()
  },

  onShow() {
    var that = this
    var monthPrefix = attendance.formatDate(new Date()).slice(0, 7)

    cloud.call('myRecords').then(function (res) {
      if (res.code !== 0) throw new Error(res.message || '读取失败')

      var employee = res.employee || null
      var employeeText = employee
        ? employee.name + ' · ' + employee.employeeNo + (employee.department ? ' · ' + employee.department : '')
        : ''

      var monthDays = 0
      var records = (res.records || []).map(function (item) {
        var weekdayIndex = new Date(item.date.replace(/-/g, '/')).getDay()
        var hasPunch = !!(item.morningIn || item.morningOut || item.afternoonIn || item.afternoonOut)
        if (item.date.indexOf(monthPrefix) === 0 && hasPunch) monthDays++

        return {
          date: item.date,
          weekday: WEEKDAYS[weekdayIndex],
          morningText: slotText(item.morningIn, item.morningInStatus) + ' → ' + slotText(item.morningOut, item.morningOutStatus),
          afternoonText: slotText(item.afternoonIn, item.afternoonInStatus) + ' → ' + slotText(item.afternoonOut, item.afternoonOutStatus),
          durationText: attendance.getTotalDuration(item),
        }
      })

      that.setData({
        employeeText: employeeText,
        records: records,
        monthDays: monthDays,
        totalDays: records.length,
      })
    }).catch(function (err) {
      that.setData({ records: [], monthDays: 0, totalDays: 0 })
      wx.showToast({ title: err.message || '云端读取失败', icon: 'none' })
    })
  },
})
