var ENV = 'cloud1-d9ge63rukf717ed7f'

function init() {
  if (!wx.cloud) return false
  wx.cloud.init({ env: ENV, traceUser: true })
  return true
}

function call(action, data) {
  var payload = {}
  for (var key in data || {}) {
    payload[key] = data[key]
  }
  payload.action = action

  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () {
      reject(new Error('云端请求超时'))
    }, 10000)

    wx.cloud.callFunction({
      name: 'attendance',
      data: payload,
      success: function (res) {
        clearTimeout(timer)
        resolve(res.result || {})
      },
      fail: function (err) {
        clearTimeout(timer)
        reject(err)
      },
    })
  })
}

module.exports = {
  ENV: ENV,
  init: init,
  call: call,
}
