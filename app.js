var cloud = require('./utils/cloud.js')

App({
  globalData: {
    cloudReady: false,
  },
  onLaunch() {
    this.globalData.cloudReady = cloud.init()
    if (this.globalData.cloudReady) {
      cloud.call('login').then(function (res) {
        if (res.code === 0) getApp().globalData.openid = res.openid
      }).catch(function () {})
    }
  },
})
